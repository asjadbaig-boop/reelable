/** Shown at once while a page is being prepared, in the shape of the page that follows. */
export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="animate-pulse">
      <div className="h-8 w-40 rounded-xl bg-line" />
      <div className="mt-3 h-5 w-56 rounded-lg bg-line" />
      <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="aspect-[9/16] rounded-2xl bg-line" />)}</div>
    </div>
  );
}
