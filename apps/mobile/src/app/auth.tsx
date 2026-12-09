import { Redirect } from "expo-router";

/** The browser's way back after Login with KOBA (koba://auth). The sign-in code itself is read in lib/auth. */
export default function AuthReturn() {
  return <Redirect href="/" />;
}
