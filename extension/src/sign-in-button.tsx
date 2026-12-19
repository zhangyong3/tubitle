import { getUiLanguage, t } from "./shared/i18n";
import { learningPageUrl } from "./shared/learning-sync";
import { useI18n } from "./shared/use-i18n";

export function SignInButton({ href }: { href?: string }) {
  useI18n();
  return <a className="panel-sign-in" href={href || learningPageUrl("sign-in", getUiLanguage())}
    target="_blank" rel="noreferrer" dir="auto">{t("登录")}</a>;
}
