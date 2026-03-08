import { Router } from 'express';
import { prismaRead, prismaWrite } from '@ccmp/database';
import { requireRole } from '../../middleware/auth.js';
import { z } from 'zod';
import { NotFoundError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';

export const kbRouter = Router();

// Zod schemas for KB validation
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
kbRouter.get('/search', async (req, res) => {
  const { q, category } = req.query;
  const limit = Math.min(parseInt(req.query.limit as string || '20', 10), 50);

  // Users can only search published articles unless they are authors
  const isAuthor = req.user && AUTHOR_ROLES.includes(req.user.role);
  
  const where: any = {};
  if (!isAuthor) {
    where.isPublished = true;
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
      updatedAt: true,
    },
    orderBy: { viewCount: 'desc' }, // show highly viewed articles first
    take: limit,
  });

  res.json({ items: articles });
});

// ── GET /kb/articles/:id ──────────────────────────────────────────────────────
// Fetch article and automatically increment viewCount (side-effect)
kbRouter.get('/articles/:id', async (req, res) => {
  const { id } = req.params;

  const isAuthor = req.user && AUTHOR_ROLES.includes(req.user.role);

  // We do this atomic update directly. If it fails due to NotFound, it throws P2025.
  try {
    const article = await prismaWrite.kbArticle.update({
      where: {
        id,
        // regular agents shouldn't even increment/read unpublished ones directly this way
        ...(!isAuthor ? { isPublished: true } : {}),
      },
      data: {
        viewCount: { increment: 1 },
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

// ── POST /kb/articles ─────────────────────────────────────────────────────────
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
      tags: tags || [],
      isPublished,
      publishedAt: isPublished ? new Date() : null,
      authorId: req.user!.id,
    },
  });

  logger.info({ articleId: article.id, authorId: req.user!.id }, 'KB Article created');
  res.status(201).json(article);
});

// ── PATCH /kb/articles/:id ────────────────────────────────────────────────────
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
    
    logger.info({ articleId: id, editorId: req.user!.id }, 'KB Article updated');
    res.json(article);
  } catch (err: any) {
    if (err.code === 'P2025') {
      throw new NotFoundError(`Knowledge Base article ${id} not found`);
    }
    throw err;
  }
});
