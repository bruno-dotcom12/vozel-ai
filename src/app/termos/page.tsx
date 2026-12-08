import type { Metadata } from "next";
import Link from "next/link";
import { Contato, PaginaLegal, Responsavel } from "@/components/legal/PaginaLegal";

export const metadata: Metadata = {
  title: "vozel.ai | Termos de Uso",
  description: "As regras para usar o vozel.ai: o que o serviço faz, o que é responsabilidade sua e o que é nossa.",
};

// Texto revisado pelo Bruno antes de cada deploy. Ao mudar algo importante, atualize VIGENCIA e TERMOS_VERSAO em
// src/lib/legal.ts (a versão fica gravada no aceite de cada conta).
export default function Termos() {
  const linkPrivacidade = <Link href="/privacidade" className="underline underline-offset-4 hover:text-tinta">Política de Privacidade</Link>;
  return <PaginaLegal
    titulo="Termos de Uso"
    resumo="O vozel.ai sugere conteúdo para o seu negócio com inteligência artificial. Você decide o que sai: nada é publicado nem respondido em seu nome sem o seu ok."
  >
    <section>
      <h2>1. Quem somos e o que é o serviço</h2>
      <p>O vozel.ai é oferecido por <Responsavel />. Ele lê o seu site e o que você conta sobre o negócio e sugere pautas, posts, roteiros de vídeo e respostas para comentários e mensagens. Também pode publicar nas redes que você conectar e mostrar como os posts foram.</p>
      <p className="mt-3">Estamos numa fase de testes com acesso por convite e sem cobrança. Ao criar a conta, você aceita estes termos e a {linkPrivacidade}.</p>
    </section>

    <section>
      <h2>2. Sua conta</h2>
      <ul>
        <li>Você precisa ter 18 anos ou mais e usar o app para o seu próprio negócio, ou para um negócio que autorizou você.</li>
        <li>Use dados verdadeiros e mantenha a senha só com você. O que for feito na sua conta é responsabilidade sua.</li>
        <li>Se perceber um acesso estranho, troque a senha e avise a gente.</li>
      </ul>
    </section>

    <section>
      <h2>3. Você aprova o que sai</h2>
      <ul>
        <li>Tudo o que o vozel.ai escreve é sugestão. Nada vai para as suas redes sem a sua aprovação, a não ser que você mesmo ligue um modo automático, e ele pode ser desligado a qualquer momento.</li>
        <li>O conteúdo publicado é seu e sai em seu nome. Leia antes de aprovar, principalmente números, preços, promessas e informações de saúde, jurídicas ou financeiras.</li>
        <li>A inteligência artificial pode errar ou soar diferente de você. Quando o app marca um trecho para você completar ou revisar, ele não deve ser publicado sem essa revisão.</li>
      </ul>
    </section>

    <section>
      <h2>4. Sem promessa de resultado</h2>
      <p>Trabalhamos para que o seu conteúdo seja bom e funcione, mas não prometemos alcance, seguidores, vendas nem que um post vá viralizar. O resultado depende do seu mercado, das redes e de muita coisa fora do nosso controle.</p>
    </section>

    <section>
      <h2>5. O seu conteúdo continua seu</h2>
      <p>Textos, fotos, vídeos e materiais que você envia, e os posts que você aprova, são seus. Você nos autoriza a guardar, processar e adaptar esse material só para prestar o serviço para você, inclusive pelos serviços listados na {linkPrivacidade}. Você garante que tem o direito de usar o que envia, como fotos de outras pessoas e vídeos de terceiros.</p>
    </section>

    <section>
      <h2>6. Redes conectadas</h2>
      <p>Ao conectar o Instagram ou o LinkedIn, você nos autoriza a publicar o que você aprovar, ler as métricas dos seus posts e, com a caixa de entrada ligada, ler e responder comentários e mensagens. Você continua sujeito às regras de cada rede. Pode desconectar quando quiser. Se uma rede mudar as regras ou bloquear o acesso, algumas funções podem parar sem aviso prévio.</p>
    </section>

    <section>
      <h2>7. O que não pode</h2>
      <ul>
        <li>Usar o app para spam, golpe, conteúdo ilegal, enganoso, discriminatório ou que viole direitos de outras pessoas.</li>
        <li>Publicar como seu o conteúdo de terceiros sem autorização.</li>
        <li>Tentar burlar os limites de uso, acessar dados de outras contas ou copiar o funcionamento do serviço.</li>
        <li>Usar o vozel.ai para comentar ou mandar mensagens em massa para perfis de outras pessoas.</li>
      </ul>
    </section>

    <section>
      <h2>8. Limites de uso</h2>
      <p>Para manter o serviço estável, cada conta tem limites diários, como o número de pautas novas, de imagens e de respostas. O app mostra quando um limite é atingido e quando ele volta.</p>
    </section>

    <section>
      <h2>9. Fase de testes</h2>
      <p>Como o serviço está em testes, funções podem mudar, sair do ar ou ser retiradas. Se o vozel.ai passar a ser pago, avisamos antes, com os preços, e nada é cobrado sem você contratar.</p>
    </section>

    <section>
      <h2>10. Saída e suspensão</h2>
      <p>Você pode parar de usar quando quiser e pedir a exclusão da conta por <Contato />. Podemos suspender ou encerrar uma conta que descumpra estes termos, avisando o motivo sempre que a lei e a segurança permitirem.</p>
    </section>

    <section>
      <h2>11. Responsabilidade</h2>
      <p>Respondemos pelo serviço nos termos da lei brasileira, inclusive o Código de Defesa do Consumidor quando ele se aplicar. Não respondemos por decisões tomadas a partir de um conteúdo que você aprovou sem revisar, nem por falhas das redes sociais e de serviços de terceiros fora do nosso controle.</p>
    </section>

    <section>
      <h2>12. Mudanças, lei e foro</h2>
      <p>Se mudarmos algo importante nestes termos, avisamos por e-mail ou no app antes de valer. Valem as leis do Brasil, e o foro é o do seu domicílio. Dúvidas: <Contato />.</p>
    </section>
  </PaginaLegal>;
}
