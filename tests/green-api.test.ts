import assert from 'node:assert/strict';
import {test} from 'node:test';
import {greenCardUpload,greenConfiguration,greenDeliveryStatus,greenMessageId,greenProblem} from '../lib/green-api';

const settings={
 WHATSAPP_DELIVERY_MODE:'green',
 GREEN_API_URL:'https://7103.api.green-api.com/',
 GREEN_API_INSTANCE_ID:'7103000001',
 GREEN_API_INSTANCE_TOKEN:'sample-test-token',
 NEXT_PUBLIC_APP_URL:'https://village.example'
};

test('GREEN API builds requests only for a valid instance host and HTTPS Passport origin',()=>{
 const green=greenConfiguration(settings);
 assert.equal(green?.endpoint('sendMessage'),'https://7103.api.green-api.com/waInstance7103000001/sendMessage/sample-test-token');
 assert.equal(green?.appOrigin,'https://village.example');
 assert.equal(green?.endpoint('sendFileByUpload'),'https://media.green-api.com/waInstance7103000001/sendFileByUpload/sample-test-token');
 assert.equal(greenConfiguration({...settings,GREEN_API_MEDIA_URL:'https://7103.media.green-api.com'})?.endpoint('sendFileByUpload'),
  'https://7103.media.green-api.com/waInstance7103000001/sendFileByUpload/sample-test-token');
 assert.equal(greenConfiguration({...settings,GREEN_API_MEDIA_URL:'https://example.com'}),null);
 for(const url of ['http://api.green-api.com','https://green-api.com.example','https://green-api.com@elsewhere.example','https://api.green-api.com/send']){
  assert.equal(greenConfiguration({...settings,GREEN_API_URL:url}),null);
 }
 assert.equal(greenConfiguration({...settings,NEXT_PUBLIC_APP_URL:'http://village.example'}),null);
 assert.equal(greenConfiguration({...settings,GREEN_API_INSTANCE_TOKEN:''}),null);
 assert.equal(greenConfiguration({...settings,WHATSAPP_DELIVERY_MODE:'manual'}),null);
});

test('HQ names the setting that stops WhatsApp, without showing its value',()=>{
 assert.equal(greenProblem(settings),null);
 assert.match(greenProblem({...settings,WHATSAPP_DELIVERY_MODE:undefined})!,/WHATSAPP_DELIVERY_MODE/);
 for(const key of ['GREEN_API_URL','GREEN_API_INSTANCE_ID','GREEN_API_INSTANCE_TOKEN','NEXT_PUBLIC_APP_URL'])
  assert.equal(greenProblem({...settings,[key]:''}),'Not sending · fix '+key+', then redeploy');
 const text=greenProblem({...settings,GREEN_API_MEDIA_URL:'https://wrong.example',GREEN_API_INSTANCE_TOKEN:'"secret value"'})!;
 assert.match(text,/GREEN_API_MEDIA_URL, GREEN_API_INSTANCE_TOKEN/);
 assert.doesNotMatch(text,/wrong|secret/);
});

test('GREEN API attaches the crew PNG to the recipient chat with a Passport caption',async()=>{
 const png=new Uint8Array([137,80,78,71]);
 const upload=greenCardUpload('919999999999@c.us','VLG-0042','Your private Village Passport',png);
 assert.equal(upload.get('chatId'),'919999999999@c.us');
 assert.equal(upload.get('caption'),'Your private Village Passport');
 const file=upload.get('file');
 assert.ok(file instanceof File);
 assert.equal(file.name,'VLG-0042-crew-card.png');
 assert.equal(file.type,'image/png');
 assert.deepEqual(new Uint8Array(await file.arrayBuffer()),png);
});

test('GREEN API namespaces receipts and only records supported delivery states',()=>{
 assert.notEqual(greenMessageId('123','ABC'),greenMessageId('124','ABC'));
 assert.equal(greenDeliveryStatus('delivered'),'delivered');
 assert.equal(greenDeliveryStatus('noAccount'),'failed');
 assert.equal(greenDeliveryStatus('suspended'),null);
});
