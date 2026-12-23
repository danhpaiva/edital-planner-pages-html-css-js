# Edital Planner

[![Testar e publicar](https://github.com/danhpaiva/edital-planner-pages-html-css-js/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/danhpaiva/edital-planner-pages-html-css-js/actions/workflows/deploy-pages.yml)
[![GitHub Pages](https://img.shields.io/badge/demo-GitHub%20Pages-17666b?logo=github&logoColor=white)](https://danhpaiva.github.io/edital-planner-pages-html-css-js/)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-17666b)](LICENSE)

![HTML5](https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-663399?logo=css&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES%20Modules-F7DF1E?logo=javascript&logoColor=black)
![PDF.js](https://img.shields.io/badge/PDF.js-4.10-555555?logo=mozilla&logoColor=white)
![Node.js](https://img.shields.io/badge/testes-Node.js%2022.12%2B-5FA04E?logo=nodedotjs&logoColor=white)
![Sem build](https://img.shields.io/badge/build-n%C3%A3o%20precisa-85CED1)

Do edital ao cronograma de estudos. Aplicação web que lê os documentos de um concurso público e monta um plano de estudos para o cargo escolhido, direto no navegador: sem backend, sem cadastro e sem etapa de build.

## Sumário

- [Funcionalidades](#funcionalidades)
- [Como usar](#como-usar)
- [Conferência da leitura](#conferência-da-leitura)
- [Rotina de estudos](#rotina-de-estudos)
- [Formato dos textos](#formato-dos-textos)
- [Executando localmente](#executando-localmente)
- [Testes](#testes)
- [Publicação](#publicação)
- [Arquitetura](#arquitetura)
- [Privacidade](#privacidade)
- [Limitações conhecidas](#limitações-conhecidas)
- [Contribuindo](#contribuindo)

## Funcionalidades

| Área | O que faz |
|---|---|
| **Importação do edital** | Recebe vários `.pdf`/`.txt` (ou um PDF único), identifica edital, anexos e retificações, usa a versão mais recente e lista os cargos. Editais de concursos diferentes enviados juntos ficam separados. |
| **Plano por cargo** | Extrai matérias, assuntos, pesos, data da prova e atribuições. Tudo é editável antes de gerar. |
| **Conferência** | Antes de montar o plano, compara o total de questões, aponta matérias suspeitas e mostra o trecho original do edital. |
| **Rotina** | Sugere dias e horas para cumprir o edital até a prova, com rotinas prontas e carga própria no fim de semana. |
| **Cronograma** | Intercala as matérias, distribui a carga por peso, divide assuntos longos e mostra início, fim, dias e horas. |
| **Usabilidade** | Prévia antes de gerar, aviso com o que ficaria de fora, lista do que fazer hoje, semanas recolhíveis, desfazer reagendamento e navegação por teclado. |
| **Acompanhamento** | Conclusão por item, reagendamento de dias perdidos, revisão espaçada (24h, 7d, 30d) e progresso por matéria. |
| **Prova** | Contagem regressiva, ritmo mínimo diário e calculadora de nota de simulados com a nota de corte. |
| **Exportação** | PDF (impressão), iCalendar (`.ics`), planilha (`.csv`), Markdown (`.md`, ida e volta) e backup (`.json`). |
| **Extras** | Pomodoro com alerta sonoro, dica do dia e temas claro e escuro. |

Há também um edital de exemplo pronto: **Analista de Sistemas**, Prefeitura de Santa Luzia/MG, Edital 01/2026. Os dados vêm dos Anexos II e IV (2ª Retificação); confira sempre a versão vigente no [site da organizadora](https://cotec.fadenor.com.br/informacoes/36/).

## Como usar

1. Em **Montar plano → Seu edital**, envie todos os documentos do concurso.
2. Escolha o cargo, clique em **Conferir e montar plano** e confirme a leitura.
3. Se quiser, ajuste matérias e assuntos em **Conteúdo**. PDFs costumam trazer quebras indesejadas.
4. Em **Sua rotina**, peça uma sugestão, escolha uma rotina pronta ou defina dias e horas, e clique em **Gerar cronograma**.
5. Marque o que concluir. Se não estudou, use **Não estudei hoje / Reagendar**.

Sem os arquivos do edital, cole o texto diretamente nos campos de matérias e assuntos.

### Modelo `.txt` padrão

Se o edital não for reconhecido, preencha o [modelo](data/modelo-edital.txt) (há um link para baixá-lo no site) e envie em **Importar o edital**. Ele funciona com qualquer banca.

```text
EDITAL PLANNER
Concurso: Prefeitura de Exemplo, Edital 01/2027
Data da prova: 14/03/2027
Zerar matéria elimina: não

CARGO: Analista Administrativo

MATÉRIA: Língua Portuguesa | 10 questões | 3 pontos
- Interpretação de textos
- Crase
```

A primeira linha identifica o formato. O que o leitor não entender aparece como aviso antes de montar o plano.

Quando um edital não é reconhecido, um arquivo não abre ou a leitura fica incompleta, o site explica o que houve e oferece o modelo para baixar.

### Colando o texto por matéria

Em **Montar plano → Colar o texto por matéria**, copie do PDF os assuntos de cada matéria e cole. O site separa os assuntos; questões, pontos e data são informados por você. Funciona com qualquer banca, sem enviar nada para fora, e o rascunho fica salvo no navegador. Colar de novo com o mesmo nome soma o texto, o que serve para juntar o conteúdo comum ao da área.

### Convertendo com uma IA

O mesmo aviso tem o botão **Copiar instruções para a IA**. Cole o texto num assistente, anexe o edital, diga o cargo (ou escolha na lista que a IA apresentar) e salve a resposta como `.txt`. Ao enviar o `.txt` **junto com o PDF original**, a tela de conferência aponta os assuntos que não aparecem no edital. Ela não detecta o que a IA deixou de fora, e o edital é enviado ao serviço que você escolher.

## Conferência da leitura

Antes de montar o plano, uma tela compara a soma das questões com o total declarado no edital, destaca matérias suspeitas (poucos assuntos, parêntese sem par, título de outra parte no meio) e mostra o trecho de onde cada matéria foi lida.

A conferência ajuda, mas não garante a leitura. Nem todo edital declara o total e, quando há vários níveis, a soma pode coincidir com o total de outro nível. Compare algumas matérias com o documento original.

## Rotina de estudos

- **Sugerir uma rotina para mim** preenche dias, horas e tempo por assunto a partir do edital e da data da prova, procurando primeiro dias de até 4h.
- **Rotinas prontas:** segunda a sexta, segunda a sábado, todos os dias, dia sim e dia não (Seg, Qua e Sex), Ter/Qui/Sáb, só fim de semana e fim de semana em dobro. Os dias são fixos; as horas são calculadas.
- **Horas no sábado e domingo:** carga própria para o fim de semana. Vazio, valem as horas por dia.

Quando a rotina escolhida não dá conta do edital, o site mostra quantos assuntos ficariam de fora e propõe alternativas (mais horas, mais dias ou menos tempo por assunto). Gerar um cronograma incompleto pede confirmação.

As rotinas sugeridas deixam, quando possível, uma folga antes da prova, e nenhum dia delas passa de 6h somando o conteúdo novo e as revisões. A conta supõe que cada assunto é concluído no dia previsto; atrasos deslocam as revisões. Uma rotina definida à mão não tem esse limite.

## Formato dos textos

```text
Língua Portuguesa (peso 30):
  - Crase
  - Concordância
Direito Constitucional:
  - Direitos fundamentais
```

- O cabeçalho é o nome da matéria, ou uma linha terminada em `:`.
- Assuntos usam recuo, `-` ou numeração composta (`1.1`).
- `Matéria: assunto 1; assunto 2` também funciona no campo de matérias.
- `(peso N)` é opcional e define a proporção da carga horária.

As revisões duram 15 minutos, caem no próximo dia de estudo e são adicionais à carga diária.

## Editando o cronograma com outra IA

1. Em **Editar com outra IA**, clique em **Exportar .md**.
2. Envie o arquivo a um assistente com o pedido, por exemplo: "acrescente assuntos de redes e redistribua a última semana".
3. Importe o arquivo devolvido em **Importar .md**. O site mostra o que vai mudar e pede confirmação.

O próprio arquivo traz as instruções de formato:

```text
## Cronograma

### 28/12/2026 (Segunda)

- [x] Língua Portuguesa | Crase | 1h
- [ ] Revisão 24h | Língua Portuguesa | Crase | 15min
```

A importação substitui o cronograma, a configuração, as matérias e o quadro da prova. Simulados registrados, tema e Pomodoro são mantidos. O arquivo contém apenas dados de estudo; para copiar tudo para outro computador, use o backup `.json`.

## Executando localmente

Módulos JavaScript não funcionam abrindo o `index.html` pelo disco (`file://`). Sirva a pasta:

```bash
python -m http.server 8000
```

Depois acesse <http://localhost:8000>.

## Testes

Os testes usam o executor nativo do Node.js 22.12 ou superior. Não há dependências para instalar.

```bash
node --test tests/*.test.mjs
```

Para medir a cobertura de todo o `js/` e exigir o mínimo de 80% em linhas, ramos e funções:

```bash
node tests/coverage.mjs
```

A cobertura é uma verificação local; o CI roda apenas os testes.

### Regressão com editais reais

[`tests/fixtures/editais`](tests/fixtures/editais) guarda o texto que o site extraiu de oito editais publicados. [`tests/editais.test.mjs`](tests/editais.test.mjs) confere, em cada um, fatos verificados no PDF (cargos, datas, questões) e compara todos os cargos com um retrato (`snapshot.json`). Assim, o ajuste de um leitor que quebre outra banca falha na hora.

Se a mudança no resultado for intencional, atualize os retratos e revise o diff antes de commitar:

```powershell
$env:UPDATE_SNAPSHOTS = '1'; node --test tests/editais.test.mjs; Remove-Item Env:UPDATE_SNAPSHOTS
```

Para incluir um edital, crie uma pasta com os arquivos `.txt` extraídos, registre os fatos conferidos no teste e gere o retrato.

Os testes da interface usam um DOM mínimo próprio ([`tests/helpers/dom.mjs`](tests/helpers/dom.mjs)) sobre o `index.html` real. Ele verifica a lógica das telas, mas não substitui um navegador: aparência, impressão e leitura de PDF real devem ser conferidas manualmente.

## Publicação

O workflow [`deploy-pages.yml`](.github/workflows/deploy-pages.yml) roda os testes em pushes e pull requests de `main` e `develop`, e publica no GitHub Pages quando a `main` é atualizada e os testes passam.

Configuração inicial, uma única vez:

1. Abra **Settings → Pages** no repositório.
2. Em **Build and deployment → Source**, escolha **GitHub Actions**.

O site fica em `https://<usuário>.github.io/<repositório>/`. Todos os caminhos são relativos, então funciona em subpastas.

## Arquitetura

HTML5, CSS3 e JavaScript (ES Modules), sem frameworks. A única dependência externa é o [PDF.js](https://mozilla.github.io/pdf.js/), carregado do cdnjs apenas quando um PDF é aberto.

```text
.
├── index.html
├── fonts/                   Plus Jakarta Sans e sua licença
├── css/
│   └── style.css            estilos, temas e impressão
├── js/
│   ├── app.js               ponto de entrada
│   ├── parser.js            leitura de .txt/.pdf e texto em matérias
│   ├── edital/              importador do edital
│   │   ├── index.js         classificação dos documentos, datas e plano do cargo
│   │   ├── areas.js         formato dividido em conhecimentos gerais e específicos
│   │   ├── markers.js       formato com cargos marcados por "●"
│   │   ├── levels.js        formato com cargos agrupados por escolaridade
│   │   ├── numbered.js      formato com um cargo e matérias numeradas
│   │   ├── outline.js       formato com o programa numerado no próprio edital
│   │   ├── review.js        conferência da leitura
│   │   ├── schooling.js     formato dividido por escolaridade
│   │   ├── tables.js        formato com quadro de disciplinas por cargo
│   │   ├── template.js      modelo .txt padrão
│   │   └── text.js          texto corrido em assuntos
│   ├── scheduler.js         datas, distribuição, reagendamento e revisões
│   ├── routine.js           carga diária e rotinas sugeridas
│   ├── exporter.js          .ics, .csv, .json e impressão
│   ├── markdown.js          exportação e importação em .md
│   ├── storage.js           localStorage e validação dos dados
│   └── ui/                  um módulo por área da tela (inclui o pedido para a IA)
├── data/
│   ├── dicas.json
│   ├── modelo-edital.txt    formato padrão para preencher
│   └── editais/             editais de exemplo
├── tests/
└── .github/workflows/
```

Os módulos na raiz de `js/` contêm a lógica; os de `js/ui/` cuidam de eventos e renderização. A interface depende da lógica, nunca o contrário. Textos vindos de arquivos são inseridos na página como texto, nunca como HTML.

**Desempenho:** os módulos são pré-carregados pelo `index.html` (`modulepreload`), e os cartões de cada semana só são criados quando ela é aberta. Ao criar um módulo em `js/`, acrescente-o à lista do `index.html`; um teste falha se faltar.

**Visual:** painel com menu lateral e cronograma em tabela; no celular o menu vai para o topo. A cor da marca é a PANTONE 14-4812 *Aqua Splash* (aproximadamente `#85CED1` em tela), com petróleo no menu e nas ações. A fonte é a [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) (licença SIL OFL), guardada em `fonts/`, sem chamadas a serviços externos.

## Privacidade

Os arquivos são processados no próprio navegador e não são enviados a servidores. O progresso fica no `localStorage`; exporte um backup antes de limpar os dados de navegação ou trocar de computador.

## Limitações conhecidas

- O importador usa regras, sem IA, e reconhece sete formatos:

  | Formato | Como o edital se organiza | Testado com |
  |---|---|---|
  | Marcadores | Cargos com `●`, linhas `PROVAS:` e anexos em arquivos separados | COTEC/FADENOR, Santa Luzia/MG |
  | Níveis | `Cargos de Ensino ...:`, matérias como `MATÉRIA: texto` e quadro de provas no edital | Instituto IBDO, Paraguaçu/MG |
  | Numerado | Um cargo por edital e matérias em `1. NOME DA MATÉRIA` | Instituto SELECON, São Gonçalo/RJ |
  | Quadros | "QUADRO I" com as disciplinas de cada cargo e, no programa, "CONHECIMENTOS ESPECÍFICOS DOS CARGOS" | Instituto Consulplan, Câmara de Belo Horizonte |
  | Numeração | Programa no corpo do edital (`18.2.4.1 CARGO (CÓDIGO 200)`), prova dividida em áreas, inclusive certo ou errado | Instituto Quadrix, Coren-SP |
  | Áreas | "CONHECIMENTOS GERAIS" e "ESPECÍFICOS", matérias em títulos com ":" e quadro de questões e pesos | IDIB, Guarda Civil de Angra dos Reis |
  | Escolaridade | "ENSINO SUPERIOR: cargos", matérias em `1. NOME:` e um bloco `4.3 CARGO` por cargo | Prefeitura de Corumbaíba/GO |

  Para outros formatos, use o [modelo `.txt`](#modelo-txt-padrão). Um novo formato entra como um leitor em `js/edital/`.
- PDFs digitalizados (apenas imagem) não são lidos.
- Os assuntos são obtidos cortando texto corrido e merecem revisão.
- Redação e provas discursivas quase nunca entram no plano: reserve tempo à parte.
- Vagas e salários (Anexo I) ainda não são extraídos.
- O `.ics` não se atualiza sozinho: depois de reagendar, importe-o novamente.

## Contribuindo

1. Crie uma branch a partir da `develop`.
2. Faça a alteração e rode os testes.
3. Use mensagens no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br/).
4. Abra um pull request para a `develop`.

## Licença

Distribuído sob a licença [MIT](LICENSE).
