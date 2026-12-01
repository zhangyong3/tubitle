import { analysisSections } from "./shared/analysis-layout";
import { t } from "./shared/i18n";

export function AnalysisText({ value, language, plain = false }: { value: string; language?: string; plain?: boolean }) {
  const direction = language === "ar" ? "rtl" : language ? "ltr" : "auto";
  if (plain) return <p className="analysis-plain" dir={direction} lang={language}>{value}</p>;
  return <div className="analysis-text">{analysisSections(value, language).map(({ heading, lines, list }, index) => {
    return <div className="analysis-section" key={index}>
      {heading && <h2 className="analysis-section-title">{t(heading)}</h2>}
      {list
        ? <ul className="analysis-entries" dir={direction} lang={language}>{lines.map((entry, entryIndex) =>
          <li key={entryIndex} dir={language ? undefined : "auto"}>{entry}</li>
        )}</ul>
        : lines.map((line, lineIndex) =>
          <p key={lineIndex} dir={direction} lang={language}>{line}</p>
        )}
    </div>;
  })}</div>;
}
