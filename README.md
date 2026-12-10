# AD Lago

Site institucional responsivo e painel administrativo independente em Next.js, React, TypeScript e Supabase.

## Executar localmente

1. Instale Node.js 20 ou superior.
2. Execute `npm install` e `npm run dev`.
3. Configure as variáveis de `.env.example` no arquivo `.env.local`. A chave `SUPABASE_SERVICE_ROLE_KEY` é usada apenas pelas rotas de servidor para convites e gestão da equipe; nunca use essa chave no navegador.
4. Aplique `supabase/migrations/202611090001_initial_schema.sql` no projeto Supabase.

O projeto Supabase deve permitir autenticação apenas para usuários convidados; não habilite cadastro público. Configure o serviço de e-mail do Supabase Auth para que os convites da equipe possam ser enviados. O primeiro perfil administrador deve ser atribuído pelo proprietário do projeto após criar o usuário no Supabase Auth, usando o SQL:

```sql
insert into public.profiles (id, display_name, role, can_publish)
select id, 'Administrador', 'admin', true
from auth.users where email = 'EMAIL_DO_ADMIN';
```

O formulário público grava pedidos de oração sem permitir consulta anônima. Sem as variáveis e a migração, o formulário informa que o serviço não está conectado e não simula envio.

## Conteúdo

Em `/admin`, a equipe pode gerenciar a página inicial, eventos, pregações e informações institucionais. Administradores também podem convidar pessoas, escolher entre os perfis administrador/editor, liberar publicação, revisar pedidos de oração e remover contas. Editores veem apenas as áreas editoriais e só publicam quando têm essa permissão. O banco continua sendo a autoridade final para os acessos.

O gerenciamento de usuários requer `SUPABASE_SERVICE_ROLE_KEY` preenchida no ambiente do servidor. Ela não deve receber o prefixo `NEXT_PUBLIC_`, ser incluída em código cliente ou compartilhada publicamente. A configuração institucional publicada pelo painel é consumida automaticamente pelo site.
