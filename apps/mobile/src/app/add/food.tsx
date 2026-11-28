import { FoodDetailScreen } from '@/screens/food-screen';

/** A food from the "Tilføj" sheet's search: amount + meal, save closes the sheet. */
export default function AddFoodScreen() {
  return <FoodDetailScreen mode="add" />;
}
