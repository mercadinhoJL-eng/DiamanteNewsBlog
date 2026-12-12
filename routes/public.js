const express = require('express');
const User = require('../models/User');
const Post = require('../models/Post');
const { getSettings, publishDue } = require('../utils/robot');
const { CATEGORIES, makeShareText, makeStoreShareText, fmtDate } = require('../utils/helpers');
const { addressLine } = require('../utils/address');
const { hasAccess } = require('../middleware/auth');
const { videoEmbed } = require('../utils/media');

const router = express.Router();

function notFound(res) {
  return res.status(404).render('message', {
    title: 'Não encontrado',
    text: 'Essa página não existe ou não está disponível.'
  });
}

// Só aparecem posts de autores com acesso ativo
async function activeAuthorIds() {
  const now = new Date();
  const users = await User.find({
    $or: [
      { role: 'admin' },
      { status: 'active', $or: [{ accessUntil: null }, { accessUntil: { $gt: now } }] }
    ]
  }).select('_id');
  return users.map((u) => u._id);
}

const AUTHOR_FIELDS = 'blogName blogSlug blogLogo';

router.get('/', async (req, res, next) => {
  try {
    await publishDue();
    const settings = await getSettings();
    const ids = await activeAuthorIds();
    const base = { status: 'published', publishAt: { $lte: new Date() }, author: { $in: ids } };

    const q = String(req.query.q || '').trim().slice(0, 60);
    const cat = CATEGORIES.includes(req.query.cat) ? req.query.cat : '';
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const perPage = 20;

    const filter = { ...base };
    if (cat) filter.category = cat;
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: rx }, { summary: rx }, { body: rx }];
    }

    const posts = await Post.find(filter)
      .sort({ publishAt: -1 })
      .skip((page - 1) * perPage)
      .limit(perPage + 1)
      .populate('author', AUTHOR_FIELDS);
    const hasMore = posts.length > perPage;
    if (hasMore) posts.pop();

    let highlights = [];
    if (!q && !cat && page === 1) {
      const hl = { ...base, $or: [{ featured: true }] };
      if (settings.trendingEnabled) hl.$or.push({ views: { $gte: settings.trendingThreshold } });
      highlights = await Post.find(hl)
        .sort({ featured: -1, views: -1 })
        .limit(6)
        .populate('author', AUTHOR_FIELDS);
    }

    res.render('home', {
      title: 'Diamante News',
      posts, highlights, categories: CATEGORIES, cat, q, page, hasMore, fmtDate
    });
  } catch (e) { next(e); }
});

router.get('/n/:slug', async (req, res, next) => {
  try {
    await publishDue();
    const post = await Post.findOne({ slug: req.params.slug }).populate('author');
    if (!post || !post.author) return notFound(res);

    const isOwner =
      req.user &&
      (req.user.role === 'admin' || String(req.user._id) === String(post.author._id));
    const visible =
      post.status === 'published' && post.publishAt <= new Date() && hasAccess(post.author);
    if (!visible && !isOwner) return notFound(res);

    if (visible && !isOwner) {
      Post.updateOne({ _id: post._id }, { $inc: { views: 1 } }).catch(() => {});
    }

    const siteUrl = res.locals.siteUrl;
    const url = siteUrl + '/n/' + post.slug;
    const blogName = post.author.blogName || 'Diamante News';
    const ogImage = post.images[0] || post.author.blogLogo || siteUrl + '/icons/icon-512.png';

    res.render('post', {
      title: post.title,
      post,
      author: post.author,
      embeds: post.videos.map(videoEmbed),
      shareText: makeShareText(post, blogName, url),
      url,
      ogTitle: post.title,
      ogDescription: post.summary,
      ogImage,
      preview: !visible,
      fmtDate
    });
  } catch (e) { next(e); }
});

router.get('/blog/:slug', async (req, res, next) => {
  try {
    await publishDue();
    const blog = await User.findOne({ blogSlug: req.params.slug });
    if (!blog || !hasAccess(blog)) return notFound(res);

    const posts = await Post.find({
      author: blog._id,
      status: 'published',
      publishAt: { $lte: new Date() }
    })
      .sort({ publishAt: -1 })
      .limit(50)
      .populate('author', AUTHOR_FIELDS);

    const base = res.locals.siteUrl;
    const profileUrl = base + '/blog/' + blog.blogSlug;
    // Compartilhar a loja inteira: os títulos das 15 matérias mais
    // recentes; se tiver mais, a lista corta em 15 e avisa "e muito mais".
    const shareItems = posts.slice(0, 15).map((p) => p.title);
    const shareLoja = 'https://wa.me/?text=' + encodeURIComponent(
      makeStoreShareText(blog, profileUrl, shareItems, posts.length > 15, addressLine(blog))
    );

    res.render('blog', {
      title: blog.blogName,
      blog, posts, fmtDate,
      shareLoja,
      ogTitle: blog.blogName + ' • Diamante News',
      ogDescription: blog.blogBio || 'Notícias de ' + blog.blogName,
      ogImage: blog.blogLogo || ''
    });
  } catch (e) { next(e); }
});

module.exports = router;
