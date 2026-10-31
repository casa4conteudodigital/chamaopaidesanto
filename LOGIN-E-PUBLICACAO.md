# Publicação com contas

Esta versão exige servidor Node.js 22.13 ou mais recente (recomendado Node 24) com disco persistente. Não pode ser publicada como arquivos estáticos nem usar a antiga pasta out.

1. Instale com npm ci.
2. Configure AUTH_SECRET com um segredo aleatório de pelo menos 32 caracteres (gere com: openssl rand -hex 32). Mantenha-o fixo e privado.
3. Configure APP_ORIGIN com a origem exata do domínio, por exemplo https://seu-dominio.com (sem barra final).
4. Configure AUTH_DATA_DIR com um diretório privado e persistente, fora da pasta pública. Restrinja o acesso ao usuário do servidor. Faça backup protegido do banco e do segredo.
5. Execute npm run build e npm start atrás de HTTPS. Cookies de produção exigem HTTPS.

Cadastro: nome, CPF com dígitos verificadores, e-mail, data de nascimento (idade calculada), gênero, senha e confirmação, aceite da privacidade. Apenas 18 anos ou mais; verificação declaratória, sem consulta a documentos. Senhas com scrypt e salt; CPF cifrado com AES-256-GCM; sessões aleatórias em cookie HttpOnly. Limitação de tentativas por e-mail e global. Não registre corpos de requisições no proxy.

Cliente e consultor possuem entradas e áreas distintas. Cadastro de consultor não publica um perfil nem concede acesso aos dados de clientes. Não há painel profissional de agenda, atendimento ou administração nesta entrega.

Conversas e pedidos seguem pelo WhatsApp após login. Não há pagamento online. Recuperação de senha e confirmação por e-mail ainda não estão integradas a um serviço de envio; não há botões simulando esses recursos. Pedidos de privacidade são tratados pela equipe no contato da página Privacidade.

Use uma única instância com SQLite e volume persistente. Para múltiplas instâncias ou hospedagem serverless, migre o armazenamento para banco gerenciado antes da publicação.
