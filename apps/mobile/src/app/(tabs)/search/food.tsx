import { FoodDetailScreen } from '@/screens/food-screen';

/** A food from the Søg tab, pushed in the tab's stack (system back + edge swipe). */
export default function SearchFoodScreen() {
  return <FoodDetailScreen mode="tab" />;
}
