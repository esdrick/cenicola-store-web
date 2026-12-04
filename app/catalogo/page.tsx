import { Suspense } from "react";
import CatalogClient from "./CatalogClient";

export const revalidate = 600;

export default function CatalogoPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-white">
          <div className="w-full px-4 sm:px-8 lg:px-12 py-6 sm:py-8">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <div key={n} className="space-y-2.5">
                  <div className="aspect-[3/4] w-full bg-slate-100 animate-pulse" />
                  <div className="h-3 w-3/4 bg-slate-100 animate-pulse" />
                  <div className="h-3 w-1/3 bg-slate-100 animate-pulse" />
                </div>
              ))}
            </div>
          </div>
        </div>
      }
    >
      <CatalogClient />
    </Suspense>
  );
}
