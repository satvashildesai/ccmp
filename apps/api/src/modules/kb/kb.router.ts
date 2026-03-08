import { Router } from 'express';
import { prismaRead, prismaWrite, indexArticle, deleteArticleIndex } from '@ccmp/database';
import { requireRole } from '../../middleware/auth.js';
import { z } from 'zod';
import { NotFoundError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';

export const kbRouter = Router();

// Zod schemas
const createArticleSchema = z.object({
  title: z.string().min(5).max(255),
  content: z.string().min(10),
  category: z.string().min(1).max(100),
  tags: z.array(z.string()).max(20).optional(),
  isPublished: z.boolean().default(false),
});

const updateArticleSchema = createArticleSchema.partial();

const AUTHOR_ROLES = ['SUPERVISOR', 'OPERATIONS_MANAGER', 'ADMIN'];

// ── GET /kb/search ────────────────────────────────────────────────────────────
// AGENT: isPublished=true enforced. SUPERVISOR+: can see drafts.
kbRouter.get('/search', async (req, res) => {
  const { q, category } = req.query;
  const limit = Math.min(parseInt(req.query.limit as string || '20', 10), 50);

  const isAuthor = req.user && AUTHOR_ROLES.includes(req.user.role);

  const where: any = {};
  if (!isAuthor) {
    where.isPublished = true; // AGENT role: only published
  }

  if (category) {
    where.category = category as string;
  }

  if (q) {
    const query = q as string;
    where.OR = [
      { title: { contains: query, mode: 'insensitive' } },
      { content: { contains: query, mode: 'insensitive' } },
      { tags: { has: query } },
    ];
  }

  const articles = await prismaRead.kbArticle.findMany({
    where,
    select: {
      id: true,
      title: true,
      category: true,
      tags: true,
      viewCount: true,
      isPublished: true,
      updatedAt: true,
    },
    orderBy: { viewCount: 'desc' },
    take: limit,
  });

  res.json({ items: articles });
});

// ── GET /kb/articles/:id ──────────────────────────────────────────────────────
// Atomic viewCount increment — NOT read-then-write
kbRouter.get('/articles/:id', async (req, res) => {
  const { id } = req.params;

  const isAuthor = req.user && AUTHOR_ROLES.includes(req.user.role);

  try {
    const article = await prismaWrite.kbArticle.update({
      where: {
        id,
        ...(!isAuthor ? { isPublished: true } : {}), // AGENT cannot fetch drafts
      },
      data: {
        viewCount: { increment: 1 }, // ← atomic, single SQL UPDATE
      },
      include: {
        author: { select: { firstName: true, lastName: true } },
      },
    });

    res.json(article);
  } catch (err: any) {
    if (err.code === 'P2025') {
      throw new NotFoundError(`Knowledge Base article ${id} not found`);
    }
    throw err;
  }
});

// ── POST /kb/articles (SUPERVISOR+) ──────────────────────────────────────────
kbRouter.post('/articles', requireRole(AUTHOR_ROLES), async (req, res) => {
  const parsed = createArticleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    return;
  }

  const { title, content, category, tags, isPublished } = parsed.data;

  const article = await prismaWrite.kbArticle.create({
    data: {
      title,
      content,
      category,
      tags: tags ?? [],
      isPublished,
      publishedAt: isPublished ? new Date() : null,
      authorId: req.user!.id,
    },
  });

  indexArticle(article).catch(err => logger.error({ err, id: article.id }, 'Meilisearch indexArticle failed'));
  logger.info({ articleId: article.id, authorId: req.user!.id }, 'KB Article created');
  res.status(201).json(article);
});

// ── PATCH /kb/articles/:id (SUPERVISOR+) ─────────────────────────────────────
kbRouter.patch('/articles/:id', requireRole(AUTHOR_ROLES), async (req, res) => {
  const { id } = req.params;

  const parsed = updateArticleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    return;
  }

  const payload: any = { ...parsed.data };

  if (payload.isPublished === true) {
    payload.publishedAt = new Date();
  } else if (payload.isPublished === false) {
    payload.publishedAt = null;
  }

  try {
    const article = await prismaWrite.kbArticle.update({
      where: { id },
      data: payload,
    });

    indexArticle(article).catch(err => logger.error({ err, id }, 'Meilisearch indexArticle failed'));
    logger.info({ articleId: id, editorId: req.user!.id }, 'KB Article updated');
    res.json(article);
  } catch (err: any) {
    if (err.code === 'P2025') {
      throw new NotFoundError(`Knowledge Base article ${id} not found`);
    }
    throw err;
  }
});

// ── DELETE /kb/articles/:id (ADMIN only) ─────────────────────────────────────
kbRouter.delete('/articles/:id', requireRole(['ADMIN']), async (req, res) => {
  const { id } = req.params;

  try {
    await prismaWrite.kbArticle.delete({ where: { id } });

    deleteArticleIndex(id).catch(err => logger.error({ err, id }, 'Meilisearch deleteArticleIndex failed'));
    logger.info({ articleId: id, actorId: req.user!.id }, 'KB Article deleted');
    res.status(204).end();
  } catch (err: any) {
    if (err.code === 'P2025') {
      throw new NotFoundError(`Knowledge Base article ${id} not found`);
    }
    throw err;
  }
});
