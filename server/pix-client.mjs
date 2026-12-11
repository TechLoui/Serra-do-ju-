import {randomUUID} from "node:crypto";
import {isPaymentId} from "./cielo-client.mjs";
const fail=(code,httpStatus=0,extra={})=>Object.assign(new Error(code),{code,httpStatus,...extra});
export function validCPF(value) {
  if(typeof value!=="string"||!/^\d{11}$/.test(value)||/^(\d)\1+$/.test(value))return false;
  for(let length=9;length<=10;length++){let sum=0;for(let i=0;i<length;i++)sum+=+value[i]*(length+1-i);let digit=(sum*10)%11;if(digit===10)digit=0;if(digit!==+value[length])return false;}
  return true;
}
function crc16(text) {let crc=0xffff;for(const byte of Buffer.from(text,"utf8")){crc^=byte<<8;for(let n=0;n<8;n++)crc=(crc&0x8000)?(crc<<1)^0x1021:crc<<1;crc&=0xffff;}return crc.toString(16).padStart(4,"0").toUpperCase();}
export function validPixCode(text,amountCents) {
  if(typeof text!=="string"||text.length<60||text.length>3000||!text.endsWith(text.slice(-4).toUpperCase())||!text.includes("br.gov.bcb.pix")&&!text.includes("BR.GOV.BCB.PIX"))return false;
  if(!/6304[A-F0-9]{4}$/.test(text)||crc16(text.slice(0,-4))!==text.slice(-4))return false;
  const bytes=Buffer.from(text,"utf8"),fields={};let at=0;
  while(at<bytes.length){const id=bytes.subarray(at,at+2).toString(),sizeText=bytes.subarray(at+2,at+4).toString();if(!/^\d{2}$/.test(id)||!/^\d{2}$/.test(sizeText))return false;const size=+sizeText;if(at+4+size>bytes.length)return false;fields[id]=bytes.subarray(at+4,at+4+size).toString();at+=4+size;}
  if(fields["00"]!=="01"||fields["53"]!=="986"||fields["58"]!=="BR")return false;
  if(fields["54"]!==undefined&&Math.round(Number(fields["54"])*100)!==amountCents)return false;
  return true;
}
export function createPixClient({env=process.env,fetchImpl=fetch}={}) {
  return {
    async create({reference,requestId=randomUUID(),amountCents,guest}) {
      if(!env.CIELO_MERCHANT_ID||!env.CIELO_MERCHANT_KEY)throw fail("CIELO_CREDENTIALS_MISSING");
      if(!/^[a-zA-Z0-9]{16,25}$/.test(reference)||!Number.isSafeInteger(amountCents)||amountCents<1||!validCPF(guest.document))throw fail("PIX_INVALID_REQUEST");
      let response;
      try {response=await fetchImpl("https://api.cieloecommerce.cielo.com.br/1/sales",{method:"POST",redirect:"error",signal:AbortSignal.timeout(20000),headers:{MerchantId:env.CIELO_MERCHANT_ID,MerchantKey:env.CIELO_MERCHANT_KEY,RequestId:requestId,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({MerchantOrderId:reference,Customer:{Name:guest.name,Identity:guest.document,IdentityType:"CPF"},Payment:{Type:"Pix",Provider:"Cielo2",Amount:amountCents,QrCode:{Expiration:1800}}})});}
      catch{throw fail("CIELO_PIX_UNCERTAIN");}
      let data;try{data=await response.json();}catch{throw fail("CIELO_PIX_UNCERTAIN",response.status);}
      if(!response.ok) {
        const item=Array.isArray(data)?data[0]:data;
        const code=String(item?.Code??item?.code??item?.Payment?.ReturnCode??"");
        const safeCode=/^[\w.-]{1,40}$/.test(code)?code:null;
        throw fail(response.status>=500||safeCode==="302"?"CIELO_PIX_UNCERTAIN":"CIELO_PIX_REJECTED",response.status,{providerCode:safeCode});
      }
      const p=data.Payment;
      if(!p||!isPaymentId(p.PaymentId)||data.MerchantOrderId!==reference||p.Amount!==amountCents||p.Type!=="Pix"||(p.Currency&&p.Currency!=="BRL")||p.Status!==12||!validPixCode(p.QrCodeString,amountCents))throw fail("CIELO_PIX_UNCERTAIN",response.status);
      return {id:p.PaymentId.toLowerCase(),reference,amountCents,status:p.Status,pix:p.QrCodeString,expiresAt:Date.now()+1800000};
    },
  };
}
