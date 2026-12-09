import { Suspense } from "react";

import Footer from "@/components/footers/footer";
import WelcomeSearch from "@/components/search/welcome-search";
import HomeNews, { HomeNewsSkeleton } from "@/components/news/home-news";
import Navbar from "@/components/navbars/navbar";
import QuickViralLinks from "@/components/quick-links/quick-viral";
import QuickViralSkeleton from "@/components/quick-links/quick-viral-skeleton";
import HomePublications from "@/components/publications/home-publications";
import DBStatistics from "@/components/statistics/db-statistics";
import DBStatisticsSkeleton from "@/components/statistics/db-statistics-skeleton";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />

      <main className="grow bg-background">
        <WelcomeSearch />
        <Suspense fallback={<HomeNewsSkeleton />}>
          <HomeNews />
        </Suspense>
        <Suspense fallback={<QuickViralSkeleton />}>
          <QuickViralLinks />
        </Suspense>
        <Suspense fallback={<DBStatisticsSkeleton />}>
          <DBStatistics />
        </Suspense>
        <HomePublications />
      </main>

      <Footer />
    </div>
  );
}
