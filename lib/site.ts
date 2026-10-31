// Atualize este arquivo para trocar o contato em todas as páginas.
export const site = {
  name: 'Chama o Pai',
  whatsapp: '5511987472313', // Número usado no botão do site original. Confirme antes do lançamento.
  email: 'contatoarcalux@gmail.com',
  location: 'Santa Cecília · São Paulo',
};
export const whatsapp = (message: string) => `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(message)}`;
export const money = (value: number) => new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'}).format(value);
export const packages = [
  {name:'Uma pergunta', price:10, count:1, text:'Uma questão. Um momento de atenção para você.', label:'Primeiro passo'},
  {name:'Três perguntas', price:15, count:3, text:'Um olhar mais amplo para as suas escolhas.', label:'Astral 15'},
  {name:'Cinco perguntas', price:20, count:5, text:'Mais espaço para explorar seus caminhos.', label:'Conversa ampliada'},
];
