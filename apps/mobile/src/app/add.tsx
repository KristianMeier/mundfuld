import { SearchScreen } from '@/screens/search-screen';

/** "Tilføj" under a meal in the diary: the search as a sheet (`?dato=&maaltid=`). */
export default function AddScreen() {
  return <SearchScreen mode="add" />;
}
