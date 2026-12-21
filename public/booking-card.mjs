import { money } from './domain.mjs';

const mpiScript = 'https://mpi.braspag.com.br/Scripts/BP.Mpi.3ds21.min.js';
const sopScript = 'https://www.pagador.com.br/post/scripts/silentorderpost-1.0.min.js';
const brasilStates = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const fail = code => Object.assign(new Error(code), { code });

export function cardFields(plan, amexEnabled, holderAddress) {
  return `<div class="booking-card-flow" data-card-fields hidden>
    <section data-card-panel="0" aria-labelledby="card-details-title" hidden>
    <p class="checkout-step-label">Cartão · Passo 1 de 3</p>
    <h2 id="card-details-title">Dados do cartão</h2>
    <div class="booking-card-fields form-grid">
    <label class="full">Nome impresso no cartão<input class="bp-sop-cardholdername" autocomplete="cc-name" maxlength="64" required></label>
    <label class="full">Número do cartão<input class="bp-sop-cardnumber bpmpi_cardnumber" inputmode="numeric" autocomplete="cc-number" maxlength="23" pattern="[0-9 ]{13,23}" required></label>
    <label class="full">Bandeira<select data-card-brand autocomplete="cc-type" required><option value="">Selecione a bandeira</option><option value="Visa">Visa</option><option value="Master">Mastercard</option><option value="Elo">Elo</option>${amexEnabled?'<option value="Amex">American Express</option>':''}</select></label>
    <label>Validade<input class="bp-sop-cardexpirationdate" autocomplete="cc-exp" inputmode="numeric" placeholder="MM/AA" maxlength="7" required></label>
    <label>Código de segurança<input class="bp-sop-cardcvv bp-sop-cardcvvc" type="password" inputmode="numeric" autocomplete="cc-csc" maxlength="4" pattern="[0-9]{3,4}" required></label>
    <p class="muted full">Os dados do cartão são processados pela Cielo.</p>
    </div>
    <div class="checkout-flow-actions"><button type="button" class="secondary" data-card-step="-1">Voltar</button><button type="button" class="primary" data-card-step="1">Continuar para endereço ↗</button></div>
    </section>
    <section data-card-panel="1" aria-labelledby="card-address-title" hidden>
    <p class="checkout-step-label">Cartão · Passo 2 de 3</p>
    <h2 id="card-address-title">Endereço de cobrança</h2>
    ${holderAddress?.country==='BRA'?'<button type="button" class="secondary checkout-billing-copy" data-use-holder-address>Usar o endereço do titular</button>':''}
    <div class="form-grid">
      <label>CEP<input class="bpmpi_billto_zipcode" autocomplete="billing postal-code" inputmode="numeric" maxlength="9" pattern="[0-9]{5}-?[0-9]{3}" required></label>
      <label>Estado<select class="bpmpi_billto_state" autocomplete="billing address-level1" required><option value="">Selecione</option>${brasilStates.map(state=>`<option>${state}</option>`).join('')}</select></label>
      <label class="full">Rua e número<input class="bpmpi_billto_street1" autocomplete="billing address-line1" maxlength="60" required></label>
      <label>Cidade<input class="bpmpi_billto_city" autocomplete="billing address-level2" maxlength="50" required></label>
      <label>Complemento e bairro (opcional)<input class="bpmpi_billto_street2" autocomplete="billing address-line2" maxlength="60"></label>
    </div>
    <div class="checkout-flow-actions"><button type="button" class="secondary" data-card-step="0">Voltar</button><button type="button" class="primary" data-card-step="2">Revisar pagamento ↗</button></div>
    </section>
    <section data-card-panel="2" aria-labelledby="card-review-title" hidden>
      <p class="checkout-step-label">Cartão · Passo 3 de 3</p>
      <h2 id="card-review-title">Revise o pagamento</h2>
      <p class="booking-card-total"><strong>${money(plan.totalCents)}</strong> no cartão · ${plan.installments}x${plan.hasInterest?` · ${money(plan.interestCents)} de juros`:''}</p>
      <p data-card-review></p>
      <label class="reservation-accept"><input type="checkbox" id="reservation-terms" required>Conferi os dados, o valor e as condições da reserva.</label>
      <div class="checkout-flow-actions"><button type="button" class="secondary" data-card-step="1">Voltar</button><button type="button" class="primary" data-pay-card>Pagar ${money(plan.totalCents)} ↗</button></div>
    </section>
    <p class="checkout-card-progress" data-card-status role="status" hidden></p>
    <p class="reservation-error" data-card-error role="alert" tabindex="-1" hidden></p>
  </div>`;
}

export function fillBillingFromHolder(container, address) {
  if (address?.country!=='BRA') return;
  const fields = {
    zipcode:address.zip_code,
    state:address.state,
    street1:`${address.street_number} ${address.street}`,
    city:address.city,
    street2:address.neighborhood,
  };
  for (const [name, value] of Object.entries(fields)) {
    const input=container.querySelector('.bpmpi_billto_'+name);
    input.value=input.maxLength>0?value.slice(0,input.maxLength):value;
  }
}

function readExpiration(value) {
  const match = /^(0[1-9]|1[0-2])\/?(\d{2}|\d{4})$/.exec(value.trim());
  if (!match) return null;
  const month = match[1];
  const year = match[2].length === 2 ? '20' + match[2] : match[2];
  return new Date(Number(year), Number(month), 1) > new Date() ? {month, year} : null;
}

export function validCardFields(container) {
  const expiration = container.querySelector('.bp-sop-cardexpirationdate');
  if (expiration) expiration.setCustomValidity(readExpiration(expiration.value) ? '' : 'Informe a validade do cartão, com mês e ano.');
  return Array.from(container.querySelectorAll('input, select')).every(input=>input.reportValidity());
}

function hiddenInputs(container, values) {
  return Object.entries(values).map(([key,value])=>{
    const input=document.createElement('input');
    input.type='hidden';
    input.className='bpmpi_'+key;
    input.value=value;
    container.append(input);
    return input;
  });
}

async function loadScript(src) {
  const script=document.createElement('script');
  script.src=src;
  const ready=new Promise((resolve,reject)=>{
    script.addEventListener('load',resolve,{once:true});
    script.addEventListener('error',()=>reject(fail('CIELO_CARD_SCRIPT_FAILED')),{once:true});
  });
  document.head.append(script);
  try { await withTimeout(ready,15000); }
  catch(error) { script.remove(); throw error; }
  return script;
}

async function withTimeout(promise, delay) {
  let timer;
  try {
    return await Promise.race([promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(fail('CIELO_CARD_TIMEOUT')),delay);
    })]);
  } finally { clearTimeout(timer); }
}

export async function authorizeCardInBrowser(container,session,draft,documentNumber,status) {
  const brand=container.querySelector('[data-card-brand]').value;
  const phone=String(draft.phone||'').replace(/\D/g,'');
  const billingPhone=phone.length<=11?'55'+phone:phone;
  const expiration=container.querySelector('.bp-sop-cardexpirationdate');
  const {month,year}=readExpiration(expiration.value);
  expiration.value=month+'/'+year;
  const number=container.querySelector('.bp-sop-cardnumber');
  number.value=number.value.replace(/\D/g,'');
  if((brand==='Amex'||/^3[47]/.test(number.value))&&!session.amexEstablishmentCode){
    number.value='';
    container.querySelector('.bp-sop-cardcvv').value='';
    throw fail('CIELO_CARD_AMEX_UNAVAILABLE');
  }
  const postalCode=container.querySelector('.bpmpi_billto_zipcode');
  postalCode.value=postalCode.value.replace(/\D/g,'');
  const hidden=hiddenInputs(container,{
    auth:'true',auth_suppresschallenge:'false',accesstoken:session.mpiToken,
    ordernumber:session.reference,currency:'BRL',totalamount:session.plan.totalCents,
    installments:session.plan.installments,paymentmethod:'Credit',
    cardexpirationmonth:month,cardexpirationyear:year,
    order_productcode:'PHY',transaction_mode:'S',merchant_url:location.origin,
    billto_customerid:documentNumber.replace(/\D/g,''),billto_contactname:[draft.first_name,draft.last_name].join(' ').trim(),
    billto_phonenumber:billingPhone,billto_email:draft.email,billto_country:'BR',
    device_channel:'Browser',device_ipaddress:session.ip||'',useraccount_guest:'true',
    ...(session.amexEstablishmentCode?{brand_establishment_code:session.amexEstablishmentCode}:{}),
  });
  let mpi;
  try {
    status('Preparando a confirmação com o banco…');
    const ready=Promise.withResolvers();
    const response=Promise.withResolvers();
    const refused=code=>()=>{
      const error=fail(code);
      ready.reject(error);
      response.reject(error);
    };
    // Callbacks podem chegar antes de a etapa seguinte começar a aguardar.
    void ready.promise.catch(()=>{});
    void response.promise.catch(()=>{});
    window.bpmpi_config=()=>({
      Environment:'PRD',Debug:false,onReady:ready.resolve,onSuccess:response.resolve,
      onFailure:refused('CIELO_CARD_3DS_FAILED'),onUnenrolled:refused('CIELO_CARD_3DS_UNAVAILABLE'),
      onError:refused('CIELO_CARD_3DS_CONNECTION'),onUnsupportedBrand:refused('CIELO_CARD_3DS_UNAVAILABLE'),
      onChallengeSuppression:refused('CIELO_CARD_3DS_FAILED'),onDisabled:refused('CIELO_CARD_3DS_CONNECTION'),
    });
    const scriptReady=loadScript(mpiScript).then(script=>{mpi=script;});
    await Promise.all([scriptReady,withTimeout(ready.promise,20000)]);
    if(typeof window.bpmpi_authenticate!=='function')throw fail('CIELO_CARD_SCRIPT_FAILED');
    status('Confirme o pagamento no seu banco, se solicitado…');
    window.bpmpi_authenticate();
    const auth=await withTimeout(response.promise,240000);
    if(!auth.Cavv)throw fail('CIELO_CARD_3DS_FAILED');

    if(typeof window.bpSop_silentOrderPost!=='function')await loadScript(sopScript);
    if(typeof window.bpSop_silentOrderPost!=='function')throw fail('CIELO_CARD_SCRIPT_FAILED');
    const holder=container.querySelector('.bp-sop-cardholdername');
    holder.value=holder.value.normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/[^a-zA-Z ]/g,' ').replace(/\s+/g,' ').trim();
    status('Protegendo os dados do cartão…');
    const token=await withTimeout(new Promise((resolve,reject)=>window.bpSop_silentOrderPost({
      accessToken:session.sopToken,environment:'production',language:'PT',
      enableBinQuery:false,enableVerifyCard:false,enableTokenize:false,cvvrequired:true,cardType:'creditCard',
      onSuccess:resolve,onInvalid:()=>reject(fail('CIELO_CARD_INVALID')),
      onError:result=>{
        const status=Number(result?.Code);
        const upstream=Array.isArray(result?.Response)?result.Response[0]?.Code:result?.Response?.Code;
        reject(Object.assign(fail('CIELO_CARD_TOKEN_FAILED'),{
          gatewayStatus:Number.isInteger(status)&&status>=0&&status<=599?status:null,
          gatewayCode:/^\d{1,5}$/.test(String(upstream))?Number(upstream):null,
        }));
      },
    })),20000);
    if(!token?.PaymentToken)throw Object.assign(fail('CIELO_CARD_TOKEN_FAILED'),{gatewayStatus:201});
    return {
      token:token.PaymentToken,brand,
      cavv:auth.Cavv,xid:auth.Xid||null,eci:String(auth.Eci),version:auth.Version,referenceId:auth.ReferenceId||null,
    };
  } finally {
    mpi?.remove();
    delete window.bpmpi_config;
    for(const field of hidden)field.remove();
    for(const field of container.querySelectorAll('.bp-sop-cardnumber,.bp-sop-cardexpirationdate,.bp-sop-cardcvvc')) field.value='';
  }
}
