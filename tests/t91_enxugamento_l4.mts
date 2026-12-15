import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P32 L4 (specs/planos/P32-enxugamento.md): Ajustes and notices. Out of Ajustes: Convites, Instalar o app, the "Privacidade
// e Segurança" box, Reiniciar a apresentação, País/Moeda/Idioma (the app stays pt-BR and BRL) and the Avatar field. Out:
// the two "Novidades" modals and the "Total Consolidado" block of Cartões. What stays is checked too. Invented values only.

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/settingsMap.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const C: any = await import(pathToFileURL(frontSrc('utils/cardsScreen.ts')).href);

/** The page's renderBlock: from its declaration to the line that starts the money helper right after it. */
const renderBlockSource = (): string => {
  const src = read('pages/Settings.tsx');
  const from = src.indexOf('function renderBlock');
  const to = src.indexOf('const money = ', from);
  assert.ok(from > 0 && to > from, 'renderBlock boundaries');
  return src.slice(from, to);
};

const REMOVED_BLOCKS = ['install', 'baseCurrency', 'language', 'country', 'restartOnboarding', 'referrals'];
const REMOVED_LABELS = ['Convites', 'Instalar o app', 'Idioma, moeda e país', 'Reiniciar a apresentação'];

console.log('\n[P32 L4] Ajustes, avisos e Cartões');

// ---- Ajustes: o mapa e a página ------------------------------------------------------------------------------------

check('settingsMap: none of the removed items is in the map, and no item opens the invites or the install', () => {
  const entries: { items: { label: string; action?: string; blocks?: string[] }[] }[] = S.SETTINGS_ENTRIES;
  const items = entries.flatMap((e) => e.items);
  for (const gone of REMOVED_LABELS) assert.ok(!items.some((i) => i.label === gone), `still in the map: ${gone}`);
  assert.ok(!items.some((i) => i.action === 'invites'), 'the invites action is still there');
  for (const block of REMOVED_BLOCKS) {
    assert.ok(!items.some((i) => i.blocks?.includes(block)), `block still in the map: ${block}`);
  }
});

check('settingsMap: Aparência e conta keeps Tema and Perfil; Avançado keeps its four items', () => {
  const entry = (id: string) => S.SETTINGS_ENTRIES.find((e: { id: string }) => e.id === id);
  assert.deepEqual(entry('appearance').items.map((i: { label: string }) => i.label), ['Tema', 'Perfil']);
  assert.deepEqual(entry('advanced').items.map((i: { label: string }) => i.label), ['Diagnóstico do leitor', 'Resetar a conta', 'Excluir a conta', 'Sobre o app']);
});

check('settingsPendency: the invites left, so the Aparência e conta entry never has a reason; Conexões keeps its own', () => {
  assert.equal(S.settingsPendency({ openFinanceProblems: 0, readerStatus: 'ok' }).appearance, null);
  assert.equal(S.settingsPendency({ openFinanceProblems: 1, readerStatus: 'ok' }).connections, 'O banco pediu nova autorização');
});

check('Settings.tsx: renderBlock draws none of the removed blocks', () => {
  const fn = renderBlockSource();
  for (const block of REMOVED_BLOCKS) assert.ok(!fn.includes(`case '${block}':`), `case ${block} is still drawn`);
});

check('Settings.tsx: the profile has no Avatar field and no "Privacidade e Segurança" box; the name field stays', () => {
  const fn = renderBlockSource();
  const profile = fn.slice(fn.indexOf("case 'profile':"), fn.indexOf("case 'theme':"));
  assert.ok(profile.length > 0, 'the profile case');
  assert.ok(!profile.includes('{t.avatar}') && !profile.includes('placeholder={t.avatar}'), 'the avatar field is still there');
  assert.ok(!profile.includes('t.privacyNotice') && !profile.includes('Aviso de Privacidade'), 'the privacy box is still there');
  assert.ok(profile.includes('{t.name}') && profile.includes('handleUpdateName'), 'the name field left');
});

check('Settings.tsx: no invites, no invite link, no restart of the presentation, no install, no country, currency or language setter', () => {
  const src = read('pages/Settings.tsx');
  for (const gone of [
    'InvitesModal', 'InvitesNotification', 'usePendingInvites', 'useReferral', 'usePWAInstall', 'handleRestartOnboarding',
    'handleCopyInviteLink', 'handleLocaleChange', 'handleBaseCurrencyChange', 'handleCountryChange', 'countryOptions',
    'setLocale', 'setBaseCurrency', 'isRestartingOnboarding', 'selectedCountry',
  ]) {
    assert.ok(!src.includes(gone), `Settings.tsx still has ${gone}`);
  }
});

check('Settings.tsx: the blocks that stay are still drawn, and the import dialog stays', () => {
  const fn = renderBlockSource();
  for (const kept of ['profile', 'theme', 'captureDiagnostics', 'captureRules', 'captureReader', 'captureDevices', 'openFinance', 'categories', 'spendingGroups', 'resetAccount', 'deleteAccount', 'appInfo']) {
    assert.ok(fn.includes(`case '${kept}':`), `case ${kept} is gone`);
  }
  assert.ok(read('pages/Settings.tsx').includes('ImportHubDialog'), 'the import dialog left');
});

check('the removed labels are not written in the Ajustes page', () => {
  const src = read('pages/Settings.tsx');
  for (const label of ['Instalar o app', 'Idioma, moeda e país', 'Reiniciar a apresentação', 'Pessoas Convidadas']) {
    assert.ok(!src.includes(label), `Settings.tsx has ${label}`);
  }
});

// ---- Novidades ------------------------------------------------------------------------------------------------------

check('the "Novidades do Prumo" modal is gone: no file, no render, no dismiss key, no analytics for it', () => {
  assert.equal(existsSync(frontSrc('components/WhatsNewModal.tsx')), false, 'WhatsNewModal.tsx');
  const notices = read('components/home/StartupNotices.tsx');
  assert.ok(!notices.includes('WhatsNew') && !notices.includes('WHATS_NEW'), 'StartupNotices still names it');
  const analytics = read('utils/analytics.ts');
  assert.ok(!analytics.includes('WHATS_NEW_MODAL') && !analytics.includes('logWhatsNewModal'), 'the analytics for it are still there');
});

check('StartupNotices keeps the monthly recap, the only window left on the Início', () => {
  const notices = read('components/home/StartupNotices.tsx');
  assert.ok(notices.includes('<MonthlyRecapModal'), 'the monthly recap left');
  assert.ok(notices.includes('useMonthlyRecapCheck'), 'the recap check left');
});

check('Accounts: the "Novidades na Tela de Contas" modal is gone (state, first-visit open, Escape, the "?" button)', () => {
  const page = read('pages/Accounts.tsx');
  for (const gone of ['isHelpModalOpen', 'setIsHelpModalOpen', 'handleCloseHelpModal', 'accountsHelpSeen', 'createPortal', 'accountsHelper']) {
    assert.ok(!page.includes(gone), `Accounts.tsx still has ${gone}`);
  }
});

// P47 #17: the new-transaction action left Contas (the "+" of every screen does it, since P47 #23)
check('Accounts keeps its screen: the selector, the sidebar and the description', () => {
  const page = read('pages/Accounts.tsx');
  for (const kept of ['AccountSelector', 'AccountSidebar', 't.accountsDescription']) {
    assert.ok(page.includes(kept), `Accounts.tsx lost ${kept}`);
  }
});

// ---- Cartões --------------------------------------------------------------------------------------------------------

check('Total Consolidado is gone: no component, no render on the desktop, no row in the phone sheet', () => {
  assert.equal(existsSync(frontSrc('components/CreditCardsSummary.tsx')), false, 'CreditCardsSummary.tsx');
  assert.ok(!read('pages/CreditCards.tsx').includes('CreditCardsSummary'), 'the desktop Cartões still draws it');
  assert.ok(!read('components/credit-cards/MobileCreditCards.tsx').includes('CreditCardsSummary'), 'the phone sheet still draws it');
});

check('cardOptionsSections: the sheet has the actions, the limit and dates and the bank check, and no "all cards" row', () => {
  assert.deepEqual(C.cardOptionsSections({ hasSelected: true, hasLimits: true, hasBankLink: true }), ['actions', 'limitDates', 'bankCheck']);
  assert.deepEqual(C.cardOptionsSections({ hasSelected: false, hasLimits: false, hasBankLink: false }), ['actions']);
});

check('the sheet keeps the bank check and the limit and dates (they moved in P27, they stay)', () => {
  const source = read('components/credit-cards/MobileCreditCards.tsx');
  const at = source.indexOf('function OptionsSheet');
  assert.ok(at > 0, 'OptionsSheet');
  const sheet = source.slice(at);
  assert.ok(sheet.includes('<CardBankCheck') && sheet.includes("aria-label={cx('cardsLimitAndDates')}"), 'the sheet lost a section');
});

// ---- convites: saem das telas, o backend fica (P32 decisão 4) --------------------------------------------------

check('invites are gone from the app: no dot on the avatar, no invites modal or bell, no invite queries or actions', () => {
  assert.equal(existsSync(frontSrc('components/InvitesModal.tsx')), false, 'InvitesModal.tsx');
  assert.equal(existsSync(frontSrc('components/InvitesNotification.tsx')), false, 'InvitesNotification.tsx');
  const offenders: string[] = [];
  for (const file of ['components/Layout.tsx', 'components/DesktopNav.tsx', 'components/mobile/MobileShell.tsx', 'pages/Settings.tsx', 'utils/mobileShell.ts', 'hooks/api/useHouseholds.ts']) {
    const text = read(file);
    for (const word of ['InvitesModal', 'InvitesNotification', 'usePendingInvites', 'useAcceptInvite', 'useRejectInvite', 'avatarHasPending', 'avatar-dot']) {
      if (text.includes(word)) offenders.push(`${file}:${word}`);
    }
  }
  assert.deepEqual(offenders, []);
});

// ---- moeda BRL sempre; idioma: português ou inglês (a P32 decisão 5 fixava pt-BR; em 08/12/2026 o usuário pediu o
// inglês, specs/estudo-ingles.md, e tests/t113_idioma.mts guarda a escolha). Fase 5 do inglês: a conta só vale quando o
// aparelho ainda não escolheu, e só pela regra de utils/accountLocale.ts (tests/t130_idioma_conta.mts). --------

check('the language is Portuguese or English, chosen on the device; the account only fills in a device with no choice', () => {
  const src = read('context/I18nContext.tsx');
  assert.ok(!src.includes("export const APP_LOCALE: Locale = 'pt-BR';"), 'the language is still fixed to pt-BR');
  assert.ok(src.includes('currentLocale()'), 'the provider does not resolve the language');
  assert.ok(!src.includes("localStorage.getItem('locale')"), 'the provider still reads the old saved locale');
  assert.ok(!src.includes('user?.locale'), 'the provider reads the account locale outside the phase 5 rule');
  assert.ok(src.includes('accountLocaleToApply('), 'the account locale must go through accountLocaleToApply (device choice wins)');
  assert.ok(src.includes("ptBR from '../i18n/pt-BR.json'") && src.includes("enUS from '../i18n/en-US.json'"), 'the other translations left the code');
});

check('the app is BRL only: the currency provider fixes the currency and ignores the saved one', () => {
  const src = read('context/CurrencyContext.tsx');
  assert.ok(src.includes("export const APP_CURRENCY: CurrencyCode = 'BRL';"), 'APP_CURRENCY is not fixed to BRL');
  assert.ok(!src.includes("localStorage.getItem('baseCurrency')") && !src.includes('user?.baseCurrency'), 'the provider still follows the saved currency');
});


// ---- chaves e eventos que só os itens removidos usavam (P32 L4 e itens 1 e 2 do coordenador) -------------------------

const L4_KEYS = ['accept', 'accountsHelper1', 'accountsHelper2', 'accountsHelper3', 'accountsHelper4', 'accountsHelper5', 'accountsHelper6', 'accountsHelper7', 'accountsHelper8', 'accountsHelperTitle', 'avatar', 'baseCurrency', 'baseCurrencyDescription', 'copyInviteLink', 'currencyChanged', 'errorAcceptingInvite', 'errorRejectingInvite', 'inviteRejected', 'invitesAccepted', 'invitesPending', 'invitesRejected', 'languageChanged', 'languageDescription', 'myInvites', 'noInvitesFound', 'noNotifications', 'noReferralsYet', 'onboardingRestarted', 'pleaseScrollToEndToContinue', 'privacyNotice', 'privacyNoticeDescription', 'pwaInstalled', 'referralCount', 'referralCountDescription', 'reject', 'restartOnboarding', 'restartOnboardingButton', 'restartOnboardingDescription', 'totalCreditLimit', 'whatsNewContinue', 'whatsNewTitle', 'whatsNewUnderstand', 'whatsNewV05Budgets1', 'whatsNewV05Budgets2', 'whatsNewV05Budgets3', 'whatsNewV05BudgetsTitle', 'whatsNewV05Cards1', 'whatsNewV05Cards2', 'whatsNewV05CardsTitle', 'whatsNewV05ForecastText', 'whatsNewV05ForecastTitle', 'youHaveNoPendingInvites', 'youHaveNoUnreadNotifications', 'youWereAddedToHousehold', 'yourInviteLink', 'commandMenuShowConfetti'];

check('the translation keys only the removed items used are gone from the interface and the eight locales', () => {
  const dir = frontSrc('i18n');
  const files = [frontSrc('context/I18nContext.tsx'), ...readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => join(dir, f))];
  const declares = (text: string, k: string): boolean =>
    text.split('\n').some((line) => {
      const t = line.trim();
      return t.startsWith(`"${k}":`) || t.startsWith(`${k}:`) || t.startsWith(`${k}?:`);
    });
  const left = files.flatMap((file) => L4_KEYS.filter((k) => declares(readFileSync(file, 'utf8'), k)).map((k) => `${file.split(/[\\/]/).pop()}:${k}`));
  assert.deepEqual(left, []);
});

check('analytics: the events for language, currency and country changes (only the removed settings used them) are gone', () => {
  const analytics = read('utils/analytics.ts');
  for (const gone of ['logLanguageChanged', 'logCurrencyChanged', 'logCountryChanged']) assert.ok(!analytics.includes(gone), gone);
});

// ---- código morto de instalação (coordenador, 3º ajuste): sem componentes, sem hook, sem chaves, sem eventos ----------

check('the install code is gone: no install prompt, no PWA info modal, no install hook', () => {
  for (const file of ['components/InstallPrompt.tsx', 'components/PWAInfoModal.tsx', 'hooks/usePWAInstall.ts']) {
    assert.equal(existsSync(frontSrc(file)), false, file);
  }
  const app = read('App.tsx');
  assert.ok(!app.includes('InstallPrompt'), 'App.tsx still names InstallPrompt (the comment too)');
});

check('the install keys and the PWA analytics events and helpers are gone from the code', () => {
  const keys = ['installApp', 'installNow', 'pwaInfoDescription', 'pwaInfoDesktopDescription', 'pwaInfoDesktopTitle', 'pwaInfoMobileDescription', 'pwaInfoMobileTitle'];
  const dir = frontSrc('i18n');
  const files = [frontSrc('context/I18nContext.tsx'), ...readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => join(dir, f))];
  const declares = (text: string, k: string): boolean =>
    text.split('\n').some((line) => {
      const t = line.trim();
      return t.startsWith(`"${k}":`) || t.startsWith(`${k}:`) || t.startsWith(`${k}?:`);
    });
  const left = files.flatMap((file) => keys.filter((k) => declares(readFileSync(file, 'utf8'), k)).map((k) => `${file.split(/[\\/]/).pop()}:${k}`));
  assert.deepEqual(left, []);
  const analytics = read('utils/analytics.ts');
  assert.ok(!/\bPWA_[A-Z_]+\b/.test(analytics), 'the PWA events are still in the enum');
  assert.ok(!analytics.includes('logPWA'), 'the PWA helpers are still in analytics.ts');
});

// ---- onboarding (coordenador, 2º ajuste): sem convite, sem idioma e sem moeda; país fica; 6 passos ----------------------

check('onboarding: the invite, language and currency step files are gone; the referral hook has no user left', () => {
  for (const file of ['components/onboarding/steps/OnboardingStep8Invite.tsx', 'components/onboarding/steps/OnboardingStep1Language.tsx', 'components/onboarding/steps/OnboardingStep3CountryCurrency.tsx', 'hooks/useReferral.ts']) {
    assert.equal(existsSync(frontSrc(file)), false, file);
  }
  const index = read('components/onboarding/steps/index.ts');
  for (const gone of ['OnboardingStep1Language', 'OnboardingStep3CountryCurrency', 'OnboardingStep8Invite']) assert.ok(!index.includes(gone), `index still exports ${gone}`);
});

check('onboarding: six steps (theme, country, name, accounts, recurring, budgets); the progress counts the last step, not a fixed 8', () => {
  const src = read('components/OnboardingModal.tsx');
  assert.ok(src.includes('type Step = 1 | 2 | 3 | 4 | 5 | 6;'), 'the Step type still has eight steps');
  assert.ok(src.includes('const ONBOARDING_LAST_STEP: Step = 6;'), 'the last step is not a constant');
  assert.ok(!/\bof 8\b/.test(src) && !src.includes('/ 8)') && !src.includes('aria-valuemax={8}'), 'the progress still counts to 8');
});

check('onboarding: no invite, no language form and no currency choice are left in the modal', () => {
  const src = read('components/OnboardingModal.tsx');
  for (const gone of ['useReferral', 'OnboardingStep8Invite', 'localeForm', 'handleStep1Submit', 'handleCopyLink', 'currency-label', 'onboardingStep1Motivational', 'setBaseCurrency', 'localeSchema']) {
    assert.ok(!src.includes(gone), `OnboardingModal still has ${gone}`);
  }
});

check('onboarding: the budget step finishes the onboarding (handleComplete), and the country step saves BRL', () => {
  const src = read('components/OnboardingModal.tsx');
  const body = (name: string): string => {
    const a = src.indexOf(`const ${name} = async`);
    assert.ok(a > 0, `${name} is missing`);
    const b = src.indexOf('\n  };', a);
    return src.slice(a, b);
  };
  assert.ok(body('handleStep6Submit').includes('handleComplete()'), 'the budget step does not finish the onboarding');
  assert.ok(!body('handleStep6Submit').includes('handleStepChange(7)'), 'the budget step still goes to a seventh step');
  assert.ok(body('handleStep2Submit').includes('currency: APP_CURRENCY'), 'the country step does not save BRL');
  assert.ok(src.includes('onboardingCompleted: true'), 'the completion lost onboardingCompleted');
});

// ---- chaves só dos passos removidos do onboarding ----------------------------------------------------------------------

const ONBOARDING_KEYS = ["copied", "copy", "currencyLabel", "errorSavingLanguage", "inviteLinkCopied", "inviteLinkLabel", "localeRequired", "onboardingStep1Description", "onboardingStep1Motivational", "onboardingStep1Title", "onboardingStep8Description", "onboardingStep8Title", "selectCurrency", "selectLanguage"];

check('onboarding: the keys only the removed steps used are gone from the interface and the eight locales', () => {
  const dir = frontSrc('i18n');
  const files = [frontSrc('context/I18nContext.tsx'), ...readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => join(dir, f))];
  const declares = (text: string, k: string): boolean =>
    text.split('\n').some((line) => {
      const t = line.trim();
      return t.startsWith(`"${k}":`) || t.startsWith(`${k}:`) || t.startsWith(`${k}?:`);
    });
  const left = files.flatMap((file) => ONBOARDING_KEYS.filter((k) => declares(readFileSync(file, 'utf8'), k)).map((k) => `${file.split(/[\\/]/).pop()}:${k}`));
  assert.deepEqual(left, []);
});

// ---- arquivos do Cursor (pedido do usuário): o projeto não usa o Cursor --------------------------------------------------

check('the Cursor rules folder is gone and .cursor/ and .cursorrules are ignored by git', () => {
  assert.equal(existsSync(join(import.meta.dirname, '..', '.cursor')), false, '.cursor/ still exists');
  const ignore = readFileSync(join(import.meta.dirname, '..', '.gitignore'), 'utf8').split(/\r?\n/);
  assert.ok(ignore.includes('.cursor/'), '.gitignore does not ignore .cursor/');
  assert.ok(ignore.includes('.cursorrules'), '.gitignore does not ignore .cursorrules');
});

check('nothing in the repository reads the Cursor rules (no code, script or test names .cursor/ or .cursorrules)', () => {
  const root = join(import.meta.dirname, '..');
  const hits: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (name === 'node_modules' || name === '.git' || name === 'dist') continue;
      if (statSync(path).isDirectory()) { walk(path); continue; }
      if (!/\.(ts|tsx|js|mjs|mts|json|md|yml|yaml|sh|ps1)$/.test(name)) continue;
      if (path.endsWith('t91_enxugamento_l4.mts')) continue; // this check names the paths on purpose
      const text = readFileSync(path, 'utf8');
      if (text.includes('.cursor/') || text.includes('.cursorrules')) hits.push(path.slice(root.length));
    }
  };
  walk(root);
  assert.deepEqual(hits, []);
});

// ---- texto do passo de país (revisão independente): sem moeda em nenhum idioma ----------------------------------------

check('onboarding country step: title and description do not mention currency in any locale; pt-BR asks the country', () => {
  const CURRENCY_WORDS: Record<string, string[]> = {
    'pt-BR': ['moeda'], 'en-US': ['currency'], 'es-ES': ['moneda'], 'fr-FR': ['devise'], 'ja-JP': ['通貨'],
    'ru-RU': ['валют'], 'zh-CN': ['货币'], 'ar-SA': ['العملة'],
  };
  const dir = frontSrc('i18n');
  const problems: string[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const data = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<string, string>;
    const locale = file.replace('.json', '');
    for (const key of ['onboardingStep3Title', 'onboardingStep3Description']) {
      const text = data[key];
      if (text === undefined) continue;
      for (const word of CURRENCY_WORDS[locale] ?? []) {
        if (text.toLowerCase().includes(word.toLowerCase())) problems.push(`${locale}:${key} says "${word}"`);
      }
    }
  }
  assert.deepEqual(problems, []);
  const pt = JSON.parse(readFileSync(join(dir, 'pt-BR.json'), 'utf8')) as Record<string, string>;
  assert.equal(pt.onboardingStep3Title, 'Qual o seu país?');
});

// ---- convite (revisão independente): ninguém envia convite até o P06; o resto do modal de membros fica -----------------

check('members modal: no invite form is drawn nor wired (the invite comes back with P06); the members list and the pending invites stay', () => {
  const src = read('components/HouseholdMembersModal.tsx');
  for (const gone of ['<InviteMemberForm', 'InviteMemberForm,', 'inviteMemberSchema', 'useForm<InviteMemberFormData>', 'inviteMember.mutateAsync', 'useInviteMember', 'logHouseholdMemberInvited', 'MAX_MEMBERS', 'isAtMemberLimit']) {
    assert.ok(!src.includes(gone), `HouseholdMembersModal still has ${gone}`);
  }
  for (const kept of ['HouseholdMembersList', 'handleCancelInvite', 'useRemoveMember', 'HouseholdMembersModalHeader', 'pendingInvites']) {
    assert.ok(src.includes(kept), `HouseholdMembersModal lost ${kept}`);
  }
  assert.ok(read('components/HouseholdSelector.tsx').includes('HouseholdMembersModal'), 'the selector no longer opens the members modal');
});

// ---- service worker (revisão independente): a tela de relatórios saiu, a lista não a cita mais --------------------------

check('service worker: /app/reports is out of SENSITIVE_ENDPOINTS; the screens that stay keep their entries', () => {
  const sw = read('../public/sw.js');
  const list = sw.slice(sw.indexOf('const SENSITIVE_ENDPOINTS = ['), sw.indexOf('];', sw.indexOf('const SENSITIVE_ENDPOINTS = [')));
  assert.ok(!list.includes("'/app/reports'"), '/app/reports is still a sensitive endpoint');
  assert.ok(!list.includes("'/app/budgets'"), '/app/budgets is still a sensitive endpoint (P32 L5)');
  for (const kept of ['/app/transactions', '/app/accounts', '/app/goals', '/app/recurring', '/app/credit-cards', '/app/settings']) {
    assert.ok(list.includes(`'${kept}'`), `${kept} left the list`);
  }
});

// ---- marketing que sobrou (revisão independente): index.html só com o que o app e o PWA precisam -----------------------

// The share preview (og, twitter, JSON-LD) is pinned by tests/t110_seo.mts.
check('index.html: no old marketing left (FAQ, keywords); title, short description, icons and manifest stay', () => {
  const html = readFileSync(join(import.meta.dirname, '..', 'index.html'), 'utf8');
  for (const gone of ['FAQPage', 'name="keywords"']) {
    assert.ok(!html.includes(gone), `index.html still has ${gone}`);
  }
  for (const kept of ['<title>Prumo', 'rel="manifest"', 'rel="apple-touch-icon"', 'rel="icon"', 'name="theme-color"', 'name="viewport"']) {
    assert.ok(html.includes(kept), `index.html lost ${kept}`);
  }
  const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '';
  assert.ok(description.length > 0 && description.length <= 120, `description is not short (${description.length} chars)`);
});

check('coming-soon.html is gone and the Vercel rule that served it for the site root is gone too', () => {
  assert.equal(existsSync(join(import.meta.dirname, '..', 'public', 'coming-soon.html')), false, 'coming-soon.html');
  const vercel = readFileSync(join(import.meta.dirname, '..', 'vercel.json'), 'utf8');
  assert.ok(!vercel.includes('coming-soon'), 'vercel.json still points to coming-soon.html');
  assert.ok(vercel.includes('"destination": "/index.html"'), 'the catch-all rewrite to the app left');
});

// ---- o que sai não aparece em nenhuma tela ou link ---------------------------------------------------------------

check('no file of the app still names the removed pieces (the translation files keep the words)', () => {
  // The names of this lote only: the public pages (P32 L3) are another branch.
  // (the help state of Contas is checked in its own test: other screens have a help modal of their own)
  const removed = ['WhatsNewModal', 'CreditCardsSummary'];
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        if (!name.startsWith('i18n')) walk(path);
      } else if (/\.(tsx?|mts)$/.test(name)) {
        const text = readFileSync(path, 'utf8');
        if (removed.some((word) => text.includes(word))) files.push(path.slice(path.indexOf('src')));
      }
    }
  };
  walk(frontSrc(''));
  assert.deepEqual(files, []);
});
