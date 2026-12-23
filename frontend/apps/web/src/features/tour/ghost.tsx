import { CirclePlay, Presentation, UsersRound } from "lucide-react";
import type { language } from "@rescuevision/i18n";
import { Skeleton } from "@rescuevision/ui";
import { PeopleGhost } from "./cards";
import { AboutLead, aboutPage, Block, FilmGhost, SlidesGhost, StartLead, startPage } from "./frame";

type Locale = ReturnType<typeof language>;

// The public pages before their code: the words are known, so only the film and the slides wait.
export function TourGhost({ page, locale }: { page: "about" | "start"; locale: Locale }) {
  const { t } = locale;
  return page === "about" ? <div data-show="film" className={aboutPage}>
    <AboutLead locale={locale} />
    <Skeleton label={t("loading")}><div className="grid gap-6">
      <Block id="film" icon={CirclePlay} title={t("filmTitle")}><FilmGhost /></Block>
      <Block id="slides" icon={Presentation} title={t("slidesTitle")}><SlidesGhost locale={locale} /></Block>
    </div></Skeleton>
  </div> : <div className={startPage}>
    <StartLead locale={locale} />
    <Block id="people" icon={UsersRound} title={t("demoPeople")} lead={t("demoPeopleHint")}><PeopleGhost locale={locale} /></Block>
  </div>;
}
