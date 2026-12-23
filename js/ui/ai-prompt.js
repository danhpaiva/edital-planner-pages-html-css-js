// Pedido pronto para um assistente de IA converter o edital no modelo .txt do site.
import { el, notify } from './dom.js';

export const AI_PROMPT = `Converta o edital de concurso em anexo para o formato de texto abaixo.

Antes de converter, se eu ainda não disse o meu cargo:
1. Liste todos os cargos do edital, numerados e agrupados por escolaridade, sem omitir nenhum.
2. Pergunte qual deles é o meu e espere a minha resposta antes de continuar.

Regras:
- Use somente o que está escrito no edital. Não invente, não complete e não resuma.
- Copie cada assunto com as mesmas palavras do edital, um por linha, começando com "- ".
- Inclua todas as matérias da prova do meu cargo, inclusive as comuns a todos os cargos.
- Procure também o conteúdo comum a um grupo de cargos ou a todas as áreas do cargo (por exemplo, "comum a todas as áreas de Perito"): ele vem antes do conteúdo da área e tem de entrar na matéria correspondente, sem faltar nada.
- "pontos" é o valor de CADA QUESTÃO, não o total da matéria. Se o quadro mostrar 60 questões, peso 2 e 120 pontos, escreva "60 questões | 2 pontos".
- Escreva os assuntos logo abaixo da linha MATÉRIA de cada um. Não crie lista separada de matérias, seção de conteúdo, totais nem resumo de conferência.
- Se o edital não informar questões ou pontos, deixe de fora. Não estime.
- Se uma linha do quadro de provas juntar duas ou mais matérias, escreva uma só MATÉRIA com os nomes juntos e os assuntos de todas.
- Antes de responder, confira se a soma das questões é o total que o edital declara para o meu cargo.
- "Zerar matéria elimina" só é "sim" se o edital disser que zerar uma disciplina da prova objetiva elimina o candidato. Se não disser, escreva "não". Nota mínima no total e regra da redação não contam.
- Se não achar a data da prova ou as inscrições, apague a linha.
- Na resposta com o arquivo (depois de saber o cargo), escreva apenas o conteúdo dele, sem explicações e sem marcação de código.

Formato:

EDITAL PLANNER
Concurso: <órgão e número do edital>
Data da prova: <dd/mm/aaaa>
Inscrições: <dd/mm/aaaa a dd/mm/aaaa>
Zerar matéria elimina: <sim ou não>

CARGO: <nome do cargo>

MATÉRIA: <nome> | <número> questões | <pontos por questão> pontos
- <assunto>
- <assunto>

(repita o bloco MATÉRIA para cada matéria; para redação ou prova discursiva, use
"MATÉRIA: Redação | 1 questão | <nota máxima> pontos | discursiva")`;

async function copy(button) {
  try {
    await navigator.clipboard.writeText(AI_PROMPT);
    notify('Instruções copiadas. Cole no assistente de IA e anexe o edital.', 'success');
  } catch (error) {
    console.warn(error);
    // Sem acesso à área de transferência, o texto fica à mão para copiar.
    const parent = button.parentElement;
    let box = parent.querySelector('textarea'); // um clique repetido não cria outra caixa
    if (!box) {
      box = el('textarea', { className: 'help__prompt', readOnly: true, rows: 8, value: AI_PROMPT });
      parent.append(box);
    }
    box.focus();
    box.select?.();
    notify('Não consegui copiar sozinho: selecione o texto abaixo e copie.', 'error');
  }
}

export function aiButton() {
  const button = el('button', { type: 'button', className: 'btn btn--primary', textContent: 'Copiar instruções para a IA' });
  button.addEventListener('click', () => copy(button));
  return button;
}
