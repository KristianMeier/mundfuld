import { Router } from 'express';
import { type FoodSearchResponse, FoodSearchQuery, apiError } from '@mundfuld/shared';
import { type AppDb, searchFoods } from '../services/food-search.js';

export function foodsRouter(getDb: () => AppDb): Router {
  const router = Router();

  router.get('/search', async (req, res) => {
    const parsed = FoodSearchQuery.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json(apiError('BAD_REQUEST', 'Skriv mellem 1 og 100 tegn for at søge.'));
      return;
    }
    const items = await searchFoods(getDb(), parsed.data.q, parsed.data.limit);
    const body: FoodSearchResponse = { items };
    res.json(body);
  });

  return router;
}
