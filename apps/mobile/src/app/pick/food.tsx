import { FoodDetailScreen } from '@/screens/food-screen';

/** A food in "Vælg vare": amount, then "Vælg" hands it back to the review. */
export default function PickFoodScreen() {
  return <FoodDetailScreen mode="pick" />;
}
