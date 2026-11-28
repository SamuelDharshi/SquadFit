import { Redirect } from 'expo-router';

/** So that /app also works on the Expo dev server, as it does on port 3000. */
export default function AppAlias() {
  return <Redirect href="/" />;
}
