import { Link } from 'react-router-dom';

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

const FEATURES: Feature[] = [
  {
    title: 'O mês de uma vez',
    text: 'Saldo previsto, contas que ainda vencem e quanto sobra no fim do mês, com o que já foi pago e o que está por vir.',
    image: '/apresentacao/inicio.webp',
    alt: 'Tela Início com saldo previsto, contas e contas a pagar do mês, em dados fictícios',
    demo: '/demo',
  },
  {
    title: 'Extrato que se lê',
    text: 'Transações agrupadas por dia, com filtros de despesa, receita e cartão. As compras chegam sozinhas pelas notificações do banco no app Android.',
    image: '/apresentacao/extrato.webp',
    alt: 'Tela Extrato com transações agrupadas por dia, em dados fictícios',
    demo: '/demo?tela=/app/transactions',
  },
  {
    title: 'Cartão sem surpresa',
    text: 'Fatura aberta com fechamento e vencimento, limite livre e o que já está previsto para os próximos meses.',
    image: '/apresentacao/cartoes.webp',
    alt: 'Tela Cartões com a fatura aberta e o limite livre, em dados fictícios',
    demo: '/demo?tela=/app/credit-cards',
  },
  {
    title: 'Fluxo dia a dia',
    text: 'Quanto as contas devem ter em cada dia dos próximos 30, 60 ou 90 dias, e quanto dá para gastar até a próxima entrada.',
    image: '/apresentacao/fluxo.webp',
    alt: 'Tela Fluxo com o saldo previsto dia a dia, em dados fictícios',
    demo: '/demo?tela=/app/cash-flow',
  },
];

const STACK = [
  'React, TypeScript e Vite, com React Query',
  'App Android com Capacitor e atualização de tela pelo ar',
  'Leitura das notificações dos bancos em Kotlin',
  'API em Fastify com Prisma e PostgreSQL',
  'Open Finance pelo Pluggy e importação de OFX e planilhas',
  // Medido no CI do main em 08/12/2026: 5.013 na API (prumo-backend, passo "Rodar testes") e 2.313 no app (1.967 em
  // "Testes de lógica" + 346 em "Simulação dos diálogos"). Um piso arredondado, para não envelhecer a cada teste novo;
  // como medir de novo está nos READMEs dos dois repositórios, na seção de testes.
  'Mais de 7 mil testes automatizados (API e app) e CI no GitHub Actions',
];

export default function Apresentacao() {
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
        <Link to="/login" className="rounded-lg px-3 py-2 text-sm font-medium text-rc-accentInk hover:bg-rc-accentSoft">
          Entrar
        </Link>
      </header>

      <main>
        <section className="mx-auto max-w-5xl px-5 pb-12 pt-8 sm:pt-16">
          <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
            Finanças da casa, com o mês previsto antes de acontecer.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-rc-ink2">
            O Prumo junta contas, cartões e investimentos de uma casa, prevê o saldo de cada dia e lê sozinho as compras
            que os bancos avisam no celular. Um projeto pessoal, em uso diário no site e no app Android.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="/demo" className="inline-flex min-h-[48px] items-center rounded-xl bg-rc-accent px-6 text-base font-semibold text-rc-onAccent shadow-sm hover:opacity-90">
              Ver demonstração
            </a>
            <Link to="/login" className="inline-flex min-h-[48px] items-center rounded-xl border border-rc-line px-6 text-base font-semibold hover:bg-rc-card2">
              Entrar
            </Link>
          </div>
          <p className="mt-3 text-sm text-rc-ink3">
            A demonstração abre o app de verdade com dados fictícios, sem cadastro. Nada é salvo.
          </p>
        </section>

        <section aria-label="O que o Prumo faz" className="mx-auto grid max-w-5xl gap-12 px-5 pb-16 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <article key={f.title} className="flex flex-col">
              <img
                alt={f.alt}
                src={f.image}
                loading="lazy"
                width={390}
                height={844}
                className="mx-auto w-full max-w-[300px] rounded-[28px] border border-rc-line shadow-lg"
              />
              <h2 className="mt-6 text-xl font-semibold">{f.title}</h2>
              <p className="mt-2 text-rc-ink2">{f.text}</p>
              <a href={f.demo} className="mt-3 text-sm font-medium text-rc-accentInk underline underline-offset-2 hover:no-underline">
                Abrir na demonstração
              </a>
            </article>
          ))}
        </section>

        <section className="border-t border-rc-line bg-rc-card2">
          <div className="mx-auto max-w-5xl px-5 py-14">
            <h2 className="text-2xl font-semibold">Como é feito</h2>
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
        Projeto pessoal de <a href="https://maxsueleinstein.dev" className="underline underline-offset-2 hover:no-underline">maxsueleinstein.dev</a>.
      </footer>
    </div>
  );
}
