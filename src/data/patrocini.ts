// Unica fonte dei patrocini per header, footer e sezione "Con il patrocinio di".
// Per aggiungerne uno: metti il logo in public/patrocini/ e aggiungi una riga qui
// (ricordati anche di public/patrocini.html, che è una pagina statica a parte).
// `scale` compensa i loghi che hanno molto spazio vuoto attorno nel file.
export interface Patrocinio {
  label: string
  logo: string
  href: string
  scale?: number
  showLabel?: boolean
}

export const patrocini: Patrocinio[] = [
  { label: 'Ministero del Turismo', logo: '/patrocini/ministero-turismo.png', href: 'https://www.ministeroturismo.gov.it' },
  { label: 'Regione del Veneto', logo: '/patrocini/regione-veneto-colore.png', href: 'https://www.regione.veneto.it' },
  { label: 'Comune di Valdobbiadene', logo: '/patrocini/Stemma-di-Valdobbiadene.webp', href: 'https://comune.valdobbiadene.tv.it', showLabel: true },
  { label: 'Colline del Prosecco di Conegliano e Valdobbiadene', logo: '/patrocini/Associazione_color-positivo%20(7)%20(4).png', href: 'https://collineconeglianovaldobbiadene.it/' },
  { label: 'AISM — Associazione Italiana Sclerosi Multipla', logo: '/patrocini/aism.png', href: 'https://www.aism.it', scale: 1.45 },
]
