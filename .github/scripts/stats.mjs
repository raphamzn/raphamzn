// Atualiza o bloco de estatísticas do README do perfil (entre os marcadores START/END).
// Roda na GitHub Action semanal; localmente: GITHUB_TOKEN=$(gh auth token) node .github/scripts/stats.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const USER = process.env.PROFILE_USER || 'raphamzn';
// PROFILE_TOKEN (token pessoal, só leitura) enxerga os repositórios privados; o GITHUB_TOKEN da
// Action não. Sem ele, na Action, repete o número de privados que já está no README.
const TOKEN = process.env.PROFILE_TOKEN || process.env.GITHUB_TOKEN;
const VE_PRIVADOS = !!process.env.PROFILE_TOKEN || !process.env.GITHUB_ACTIONS;
const README = new URL('../../README.md', import.meta.url);
const START = '<!--START_SECTION:stats-->';
const END = '<!--END_SECTION:stats-->';

if (!TOKEN) throw new Error('GITHUB_TOKEN ausente');

const query = `query($login: String!) {
  user(login: $login) {
    repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) { totalCount }
    privados: repositories(ownerAffiliations: OWNER, privacy: PRIVATE) { totalCount }
    contributionsCollection {
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { weekday contributionCount } }
      }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `bearer ${TOKEN}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query, variables: { login: USER } }),
});
const json = await res.json();
if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));

const { repositories, privados, contributionsCollection: cc } = json.data.user;
const readme = readFileSync(README, 'utf8');
const anterior = readme.match(/🔑 ([\d.]+) repositórios privados/)?.[1];
const qtdPrivados = VE_PRIVADOS ? privados.totalCount.toLocaleString('pt-BR') : anterior;
const cal = cc.contributionCalendar;

const fmt = (n) => n.toLocaleString('pt-BR');
const bar = (pct) => {
  const filled = Math.round((pct / 100) * 25);
  return '█'.repeat(filled) + '░'.repeat(25 - filled);
};

// weekday do GitHub: 0 = domingo. Mostra de segunda a domingo.
const nomes = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const porDia = Array(7).fill(0);
for (const w of cal.weeks) for (const d of w.contributionDays) porDia[d.weekday] += d.contributionCount;
const total = porDia.reduce((a, b) => a + b, 0) || 1;
const ordem = [1, 2, 3, 4, 5, 6, 0];
const melhor = ordem.reduce((a, b) => (porDia[b] > porDia[a] ? b : a), 1);

const linhas = ordem.map((i) => {
  const pct = (porDia[i] / total) * 100;
  return `${nomes[i].padEnd(16)}${`${fmt(porDia[i])} contribuições`.padEnd(22)}${bar(pct)}   ${pct.toFixed(2).padStart(5, '0')} %`;
});

const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

const bloco = `${START}
**📊 Meus números no GitHub (últimos 12 meses)**

> 🏆 ${fmt(cal.totalContributions)} contribuições
>
> 🔒 ${fmt(cc.restrictedContributionsCount)} delas em repositórios privados
>
> 📦 ${fmt(repositories.totalCount)} repositórios públicos
${qtdPrivados ? `>\n> 🔑 ${qtdPrivados} repositórios privados\n` : ''}
📅 **Sou mais produtivo na ${nomes[melhor].toLowerCase()}**

\`\`\`text
${linhas.join('\n')}
\`\`\`

<sub>Atualizado automaticamente em ${hoje}.</sub>
${END}`;

const ini = readme.indexOf(START);
const fim = readme.indexOf(END);
if (ini < 0 || fim < 0) throw new Error('marcadores não encontrados no README');
const novo = readme.slice(0, ini) + bloco + readme.slice(fim + END.length);
writeFileSync(README, novo);
console.log(novo === readme ? 'sem mudança' : 'README atualizado');
