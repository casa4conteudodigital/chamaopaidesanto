// Tipo do consultor exibido no site e perfis fixos da casa.
// Os demais consultores criam o próprio perfil em /painel/perfil/ e aparecem depois da aprovação da equipe
// (veja lib/profiles.ts, que junta os perfis fixos com os do banco).
export type Consultant = {
  slug: string; name: string; role: string; initials: string;
  image?: string; profileImage?: string; coverImage?: string;
  specialties: string[]; bio: string; about: string[]; languages: string;
  demo: boolean; whatsapp?: string; tone: string;
  /** Pode receber pacotes de perguntas (Astral 15). Consultores novos atendem só ao vivo. */
  questions?: boolean;
  since?: number;
};

export const consultants: Consultant[] = [
 {slug:'pai-vinny',whatsapp:'5511987472313',name:'Vinny de Logun',role:'Sacerdote de Umbanda, astrólogo e tarólogo',initials:'PV',image:'/assets/vinny-consultor.jpg',profileImage:'/assets/vinny-perfil.jpg',specialties:['Tarot','Astrologia','Búzios'],bio:'Mais de 40 anos de caminhada espiritual, com escuta, respeito e acolhimento.',about:['Sou Vinny Puttini. A espiritualidade faz parte da minha história há mais de 40 anos. Como pai de santo, astrólogo e tarólogo, ofereço um espaço para conversar sobre suas perguntas e seus caminhos.','Amor, trabalho, autoconhecimento ou uma fase de mudança: cada encontro começa pela sua história. Minha proposta é receber você com atenção, sem perder de vista sua autonomia e suas escolhas.'],languages:'Português, inglês e espanhol',demo:false,tone:'violet',questions:true},
];
