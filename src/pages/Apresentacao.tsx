import { Link } from 'react-router-dom';
import { useI18n } from '../context/I18nContext';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { presentationShot } from '../utils/landingRoute';

/**
 * What "/" shows to someone who has not signed in on the site: what Prumo is, prints of the demo (invented data) and
 * the two ways in, the demo (/demo) and the login. No call to the API. tests/t108_apresentacao.mts.
 */

interface Feature {
  title: string;
  text: string;
  image: string;
  alt: string;
  demo: string;
}

export default function Apresentacao() {
  const { t, locale } = useI18n();
  const FEATURES: Feature[] = [
    { title: t.presentationHomeTitle, text: t.presentationHomeText, image: '/apresentacao/inicio.webp', alt: t.presentationHomeAlt, demo: '/demo' },
    { title: t.presentationStatementTitle, text: t.presentationStatementText, image: '/apresentacao/extrato.webp', alt: t.presentationStatementAlt, demo: '/demo?tela=/app/transactions' },
    { title: t.presentationCardsTitle, text: t.presentationCardsText, image: '/apresentacao/cartoes.webp', alt: t.presentationCardsAlt, demo: '/demo?tela=/app/credit-cards' },
    { title: t.presentationFlowTitle, text: t.presentationFlowText, image: '/apresentacao/fluxo.webp', alt: t.presentationFlowAlt, demo: '/demo?tela=/app/cash-flow' },
  ];
  // The test count is a rounded floor measured on the CI of main (08/12/2026: 5.013 in the API, 2.319 in the app); the
  // READMEs of both repositories say how to measure it again.
  const STACK = [
    t.presentationStackFrontend,
    t.presentationStackAndroid,
    t.presentationStackKotlin,
    t.presentationStackApi,
    t.presentationStackOpenFinance,
    t.presentationStackTests,
  ];
  return (
    <div
      className="min-h-screen bg-rc-bg text-rc-ink"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <span className="flex items-center gap-2 text-lg font-semibold">
          <img src="/favicon.svg" alt="" className="h-7 w-7" />
          Prumo
        </span>
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <Link to="/login" className="rounded-lg px-3 py-2 text-sm font-medium text-rc-accentInk hover:bg-rc-accentSoft">
            {t.presentationSignIn}
          </Link>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-5xl px-5 pb-12 pt-8 sm:pt-16">
          <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
            {t.presentationHeadline}
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-rc-ink2">{t.presentationIntro}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="/demo" className="inline-flex min-h-[48px] items-center rounded-xl bg-rc-accent px-6 text-base font-semibold text-rc-onAccent shadow-sm hover:opacity-90">
              {t.presentationSeeDemo}
            </a>
            <Link to="/login" className="inline-flex min-h-[48px] items-center rounded-xl border border-rc-line px-6 text-base font-semibold hover:bg-rc-card2">
              {t.presentationSignIn}
            </Link>
          </div>
          <p className="mt-3 text-sm text-rc-ink3">
            {t.presentationDemoNote}
          </p>
        </section>

        <section aria-label={t.presentationFeaturesLabel} className="mx-auto grid max-w-5xl gap-12 px-5 pb-16 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <article key={f.title} className="flex flex-col">
              <img
                alt={f.alt}
                src={presentationShot(f.image, locale)}
                loading="lazy"
                width={390}
                height={844}
                className="mx-auto w-full max-w-[300px] rounded-[28px] border border-rc-line shadow-lg"
              />
              <h2 className="mt-6 text-xl font-semibold">{f.title}</h2>
              <p className="mt-2 text-rc-ink2">{f.text}</p>
              <a href={f.demo} className="mt-3 text-sm font-medium text-rc-accentInk underline underline-offset-2 hover:no-underline">
                {t.presentationOpenInDemo}
              </a>
            </article>
          ))}
        </section>

        <section className="border-t border-rc-line bg-rc-card2">
          <div className="mx-auto max-w-5xl px-5 py-14">
            <h2 className="text-2xl font-semibold">{t.presentationHowBuilt}</h2>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2">
              {STACK.map((item) => (
                <li key={item} className="rounded-xl border border-rc-line bg-rc-card px-4 py-3 text-rc-ink2">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="mx-auto max-w-5xl px-5 py-8 text-sm text-rc-ink3">
        {t.presentationFooter} <a href="https://maxsueleinstein.dev" className="underline underline-offset-2 hover:no-underline">maxsueleinstein.dev</a>.
      </footer>
    </div>
  );
}
