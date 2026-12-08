# Waitlist

The standalone page is at `/lista-de-espera` (waitlist), in the same project and the same deploy as the home page. The home page uses the same hero, the same steps and the same example, but keeps the product working with the "Começar agora" ("Get started") CTA.

It keeps the landing page's visual identity, replaces the try-it flow with a signup (company name and email), removes prices from the new page and presents the product as in development. It does not promise a launch date or immediate access.

Sections: top with the form, demo video (`/video/demo*.mp4`), "How it works" in four steps that light up on their own as the person scrolls (`ComoFuncionaEspera.tsx`), the example "From your words to a ready post" with the 4:5 loop `/video/fala-ao-post.mp4` (`VideoFalaAoPost.tsx`, which only plays when visible), frequently asked questions and a final call to action. With reduced motion, all steps stay visible and the video shows only the poster.

## Persistence and publishing

The form uses `POST /api/lista-de-espera` and writes to the `leads` table already defined in `supabase/schema.sql`, with `origem = 'lista-de-espera'`. Supabase comes from the Vercel Marketplace, which already registered `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in production, preview and development (see `DEPLOY.md`). The service key stays on the server only. Without Supabase, or if the write fails, the API returns 503 and the form does not confirm the signup.

The route ships with the rest of the app in the production deploy (`vercel deploy --prod --yes`). To promote it, share `https://social-ai-beige.vercel.app/lista-de-espera`.

To view and export the signups, use `/admin/lista-de-espera` (password `ADMIN_PASSWORD`, with a CSV button) or, in Supabase, filter `leads.origem` by `lista-de-espera`. The fields used are `nome` (required, 2 to 120 characters), `empresa` (required, 2 to 120 characters), `email`, `origem` and `criado_em`. This version does not send a confirmation email and does not deduplicate; repeated signups stay as separate rows. Honor opt-out requests before sending any new communication.

## Verification before promoting

Confirm the write with an authorized test address in the deployment's database, check the origin and delete that test record. Local validation with a mocked database covers success and failure, but does not verify the credentials or permissions of the published environment.
