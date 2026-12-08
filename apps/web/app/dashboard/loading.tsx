/**
 * Shown the moment a dashboard tab is tapped, while the page loads. It also lets Next.js prefetch each tab's
 * shell from the menu, so switching tabs feels instant instead of waiting on the server.
 */
export default function Loading() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-5 w-2/3 rounded-full bg-surface" />
      <div className="h-28 rounded-[22px] border border-line bg-surface" />
      <div className="h-28 rounded-[22px] border border-line bg-surface" />
      <div className="h-28 rounded-[22px] border border-line bg-surface" />
    </div>
  );
}
