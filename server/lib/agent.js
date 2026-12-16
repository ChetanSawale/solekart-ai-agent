// agent.js — the brain of the Support AI Agent (rule-based MVP).
//
// How it works, in 3 steps you can explain in an interview:
//   1. detectLanguage() — guesses the customer's language from script / keywords.
//   2. detectIntent() — works out WHAT they want (product, order, return, ...).
//   3. answerQuery() — answers ONLY from products.json / orders.json /
//      policies.json. If nothing matches, it says so and offers a human.
//      It never invents a price, a date, or a product that is not in the data.
//
// LLM upgrade (wired, key-gated): answerQueryLive() below runs this rule
//   engine first for grounding, then — only when GEMINI_API_KEY is set —
//   lets Gemini (server/lib/gemini.js) rewrite the reply in natural
//   language, using ONLY the matched products + policies as context.
//   This rule-based engine stays the fallback and the guardrail: any
//   Gemini failure, or an escalated / unknown query, returns the reply
//   below unchanged. See LIVE_WIRING_PLAN.md.

const fs = require('fs');
const path = require('path');
const { isGeminiConfigured, rewriteReply } = require('./gemini');

function loadJson(name) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', name), 'utf8'));
}

// ---------------------------------------------------------------- language
// Short template replies in each supported language. Product names, prices
// and order details stay in English (that is the catalog data); the
// greeting / explanation around them is in the customer's language.
const T = {
  en: {
    greeting: "Hello! How can I help you? Ask about a product, track your order, or ask about returns / refunds.",
    return: "Here's our return policy:",
    refund: "Here's how refunds work:",
    delivery: "Here's our delivery info:",
    payment: "Here's how payment works:",
    human: "Connecting you to a human support agent. Please wait a moment — I've shared your chat so far, so you won't have to repeat yourself.",
    fallback: "I'm sorry, I couldn't find that in our store information. Could you rephrase it, or say the product name / order ID? You can also type 'human' to talk to a person.",
    productNotFound: "I couldn't find a product matching that in our catalog. Could you try the product name, brand, or type — for example 'running shoes', 'sneakers' or 'formal shoes'?",
    needOrderId: "Please share your order ID (for example ORD1002) and I'll check its status.",
    orderNotFound: "I couldn't find that order ID. Please check it — our sample orders are ORD1001 to ORD1005.",
    compareIntro: "Here's a quick comparison of the two products:",
    outOfStock: "Sorry, this product is currently out of stock.",
    inStock: "In stock",
    size: "Size help: most of our shoes are true to size — order your usual UK size. Running shoes: go half a size up if you are between sizes. Formal leather shoes stretch slightly, so your usual size is fine.",
    recommend: "Here are my top picks for you:",
  },
  hi: {
    greeting: "नमस्ते! मैं आपकी कैसे मदद कर सकता हूँ? आप किसी प्रोडक्ट के बारे में पूछ सकते हैं, अपना ऑर्डर ट्रैक कर सकते हैं, या रिटर्न / रिफंड के बारे में जान सकते हैं।",
    return: "हमारी रिटर्न पॉलिसी इस प्रकार है:",
    refund: "रिफंड इस तरह काम करता है:",
    delivery: "डिलीवरी की जानकारी इस प्रकार है:",
    payment: "भुगतान इस तरह काम करता है:",
    human: "आपको हमारे सपोर्ट एजेंट से जोड़ा जा रहा है। कृपया थोड़ा इंतज़ार करें — आपकी अब तक की चैट शेयर कर दी गई है, इसलिए आपको दोबारा बताने की ज़रूरत नहीं है।",
    fallback: "माफ़ कीजिए, मुझे यह हमारी स्टोर जानकारी में नहीं मिला। कृपया इसे दोबारा लिखें, या प्रोडक्ट का नाम / ऑर्डर ID बताएं। किसी व्यक्ति से बात करने के लिए 'human' लिखें।",
    productNotFound: "मुझे कैटलॉग में इस नाम का कोई प्रोडक्ट नहीं मिला। कृपया प्रोडक्ट का नाम, ब्रांड या प्रकार लिखें — जैसे 'running shoes', 'sneakers' या 'formal shoes'।",
    needOrderId: "कृपया अपना ऑर्डर ID बताएं (जैसे ORD1002), मैं उसका स्टेटस देखूँगा।",
    orderNotFound: "मुझे वह ऑर्डर ID नहीं मिला। कृपया जाँच लें — हमारे सैंपल ऑर्डर ORD1001 से ORD1005 तक हैं।",
    compareIntro: "दोनों प्रोडक्ट्स की तुलना इस प्रकार है:",
    outOfStock: "माफ़ कीजिए, यह प्रोडक्ट अभी स्टॉक में नहीं है।",
    inStock: "स्टॉक में है",
    size: "साइज़ मदद: हमारे ज़्यादातर जूते true to size होते हैं — अपना usual UK size लें। Running shoes में अगर आप दो साइज़ के बीच में हैं, तो आधा साइज़ बड़ा लें। Formal leather थोड़ा stretch होता है, इसलिए usual size ठीक है।",
    recommend: "आपके लिए मेरे top picks:",
  },
  mr: {
    greeting: "नमस्कार! मी तुमची कशी मदत करू शकतो? तुम्ही प्रोडक्टबद्दल विचारू शकता, ऑर्डर ट्रॅक करू शकता किंवा रिटर्न / रिफंडबद्दल विचारू शकता.",
    return: "आमची रिटर्न पॉलिसी अशी आहे:",
    refund: "रिफंड असे काम करते:",
    delivery: "डिलिव्हरीची माहिती अशी आहे:",
    payment: "पेमेंट असे काम करते:",
    human: "तुम्हाला आमच्या सपोर्ट एजंटशी जोडत आहे. कृपया थोडा वेळ थांबा — तुमची आतापर्यंतची चॅट शेअर केली आहे, त्यामुळे तुम्हाला पुन्हा सांगण्याची गरज नाही.",
    fallback: "माफ करा, मला हे आमच्या स्टोअर माहितीत सापडले नाही. कृपया पुन्हा लिहा, किंवा प्रोडक्टचे नाव / ऑर्डर ID सांगा. माणसाशी बोलण्यासाठी 'human' लिहा.",
    productNotFound: "मला कॅटलॉगमध्ये त्या नावाचे प्रोडक्ट सापडले नाही. कृपया प्रोडक्टचे नाव, ब्रँड किंवा प्रकार लिहा — जसे 'running shoes', 'sneakers' किंवा 'formal shoes'.",
    needOrderId: "कृपया तुमचा ऑर्डर ID सांगा (उदाहरणार्थ ORD1002), मी त्याचे स्टेटस पाहतो.",
    orderNotFound: "मला तो ऑर्डर ID सापडला नाही. कृपया तपासा — आमचे सॅम्पल ऑर्डर ORD1001 ते ORD1005 आहेत.",
    compareIntro: "दोन्ही प्रोडक्ट्सची तुलना अशी आहे:",
    outOfStock: "माफ करा, हे प्रोडक्ट सध्या स्टॉकमध्ये नाही.",
    inStock: "स्टॉकमध्ये आहे",
    size: "साइझ मदत: आमचे बहुतेक शूज true to size असतात — तुमचा नेहमीचा UK साइझ घ्या. Running शूजमध्ये दोन साइझमध्ये असाल तर अर्धा साइझ मोठा घ्या. Formal leather थोडे stretch होते, त्यामुळे नेहमीचा साइझ ठीक आहे.",
    recommend: "तुमच्यासाठी माझे top picks:",
  },
  ta: {
    greeting: "வணக்கம்! நான் உங்களுக்கு எப்படி உதவ முடியும்? தயாரிப்பு பற்றி கேட்கலாம், ஆர்டரை கண்காணிக்கலாம், அல்லது திரும்ப / பணம் திருப்பித் தருவது பற்றி கேட்கலாம்.",
    return: "எங்கள் திரும்பப் பெறும் கொள்கை:",
    refund: "பணம் திருப்பித் தருவது இப்படித்தான்:",
    delivery: "டெலிவரி தகவல்:",
    payment: "கட்டணம் இப்படித்தான்:",
    human: "உங்களை மனித ஆதரவு முகவருடன் இணைக்கிறேன். சிறிது காத்திருங்கள் — உங்கள் உரையாடல் பகிரப்பட்டுள்ளது, எனவே மீண்டும் சொல்ல வேண்டியதில்லை.",
    fallback: "மன்னிக்கவும், இதை எங்கள் கடை தகவலில் கண்டுபிடிக்க முடியவில்லை. மீண்டும் கேட்கவும், அல்லது தயாரிப்பு பெயர் / ஆர்டர் ID சொல்லவும். மனிதருடன் பேச 'human' என தட்டச்சு செய்யவும்.",
    productNotFound: "இந்த பெயரில் எங்கள் பட்டியலில் தயாரிப்பு இல்லை. தயாரிப்பு பெயர், பிராண்ட் அல்லது வகையை முயற்சிக்கவும் — எடுத்துக்காட்டாக 'running shoes', 'sneakers' அல்லது 'formal shoes'.",
    needOrderId: "உங்கள் ஆர்டர் ID-ஐ பகிரவும் (எடுத்துக்காட்டாக ORD1002), நான் நிலையை பார்க்கிறேன்.",
    orderNotFound: "அந்த ஆர்டர் ID-ஐ கண்டுபிடிக்க முடியவில்லை. சரிபார்க்கவும் — எங்கள் மாதிரி ஆர்டர்கள் ORD1001 முதல் ORD1005 வரை.",
    compareIntro: "இரண்டு தயாரிப்புகளின் ஒப்பீடு:",
    outOfStock: "மன்னிக்கவும், இந்த தயாரிப்பு தற்போது இருப்பில் இல்லை.",
    inStock: "இருப்பில் உள்ளது",
    size: "அளவு உதவி: எங்கள் காலணிகள் பெரும்பாலும் true to size — உங்கள் வழக்கமான UK அளவை எடுங்கள். Running காலணிகளில் இரண்டு அளவுகளுக்கு இடையில் இருந்தால் அரை அளவு பெரியதை எடுங்கள்.",
    recommend: "உங்களுக்கான என் சிறந்த தேர்வுகள்:",
  },
  bn: {
    greeting: "নমস্কার! আমি কীভাবে সাহায্য করতে পারি? আপনি পণ্য সম্পর্কে জানতে পারেন, অর্ডার ট্র্যাক করতে পারেন, বা রিটার্ন / রিফান্ড সম্পর্কে জানতে পারেন।",
    return: "আমাদের রিটার্ন নীতি:",
    refund: "রিফান্ড এভাবে কাজ করে:",
    delivery: "ডেলিভারির তথ্য:",
    payment: "পেমেন্ট এভাবে কাজ করে:",
    human: "আপনাকে আমাদের সাপোর্ট এজেন্টের সঙ্গে যুক্ত করা হচ্ছে। একটু অপেক্ষা করুন — আপনার এখন পর্যন্ত চ্যাট শেয়ার করা হয়েছে, তাই আবার বলতে হবে না।",
    fallback: "দুঃখিত, আমাদের স্টোরের তথ্যে এটি খুঁজে পেলাম না। আবার লিখুন, অথবা পণ্যের নাম / অর্ডার ID দিন। মানুষের সঙ্গে কথা বলতে 'human' লিখুন।",
    productNotFound: "ক্যাটালগে এই নামের কোনো পণ্য পেলাম না। পণ্যের নাম, ব্র্যান্ড বা ধরন লিখুন — যেমন 'running shoes', 'sneakers' বা 'formal shoes'।",
    needOrderId: "আপনার অর্ডার ID দিন (যেমন ORD1002), আমি স্ট্যাটাস দেখছি।",
    orderNotFound: "ওই অর্ডার ID পেলাম না। যাচাই করুন — আমাদের নমুনা অর্ডার ORD1001 থেকে ORD1005।",
    compareIntro: "দুটি পণ্যের তুলনা:",
    outOfStock: "দুঃখিত, এই পণ্যটি এখন স্টকে নেই।",
    inStock: "স্টকে আছে",
    size: "সাইজ সাহায্য: আমাদের বেশিরভাগ জুতো true to size — আপনার usual UK সাইজ নিন। Running জুতোয় দুই সাইজের মাঝে থাকলে আধা সাইজ বড় নিন।",
    recommend: "আপনার জন্য আমার সেরা পছন্দগুলো:",
  },
  te: {
    greeting: "నమస్కారం! నేను మీకు ఎలా సహాయం చేయగలను? మీరు ఉత్పత్తి గురించి అడగవచ్చు, ఆర్డర్‌ను ట్రాక్ చేయవచ్చు లేదా రిటర్న్ / రీఫండ్ గురించి అడగవచ్చు.",
    return: "మా రిటర్న్ పాలసీ:",
    refund: "రీఫండ్ ఇలా పనిచేస్తుంది:",
    delivery: "డెలివరీ సమాచారం:",
    payment: "చెల్లింపు ఇలా పనిచేస్తుంది:",
    human: "మిమ్మల్ని మా సపోర్ట్ ఏజెంట్‌తో కలుపుతున్నాను. కొంచెం వేచి ఉండండి — మీ చాట్ ఇప్పటివరకు షేర్ చేయబడింది, కాబట్టి మళ్లీ చెప్పాల్సిన అవసరం లేదు.",
    fallback: "క్షమించండి, మా స్టోర్ సమాచారంలో ఇది దొరకలేదు. దయచేసి మళ్లీ అడగండి, లేదా ఉత్పత్తి పేరు / ఆర్డర్ ID చెప్పండి. మనిషితో మాట్లాడటానికి 'human' అని టైప్ చేయండి.",
    productNotFound: "మా కేటలాగ్‌లో ఈ పేరుతో ఉత్పత్తి దొరకలేదు. ఉత్పత్తి పేరు, బ్రాండ్ లేదా రకం ప్రయత్నించండి — ఉదాహరణకు 'running shoes', 'sneakers' లేదా 'formal shoes'.",
    needOrderId: "దయచేసి మీ ఆర్డర్ ID ఇవ్వండి (ఉదాహరణకు ORD1002), నేను స్థితిని చూస్తాను.",
    orderNotFound: "ఆ ఆర్డర్ ID దొరకలేదు. దయచేసి తనిఖీ చేయండి — మా నమూనా ఆర్డర్లు ORD1001 నుండి ORD1005 వరకు.",
    compareIntro: "రెండు ఉత్పత్తుల పోలిక:",
    outOfStock: "క్షమించండి, ఈ ఉత్పత్తి ప్రస్తుతం స్టాక్‌లో లేదు.",
    inStock: "స్టాక్‌లో ఉంది",
    size: "సైజు సహాయం: మా షూలు చాలావరకు true to size — మీ సాధారణ UK సైజు తీసుకోండి. Running షూలలో రెండు సైజుల మధ్య ఉంటే అర సైజు పెద్దది తీసుకోండి.",
    recommend: "మీ కోసం నా టాప్ ఎంపికలు:",
  },
  es: {
    greeting: "¡Hola! ¿Cómo puedo ayudarte? Puedes preguntar por un producto, rastrear tu pedido o consultar devoluciones y reembolsos.",
    return: "Nuestra política de devoluciones:",
    refund: "Así funcionan los reembolsos:",
    delivery: "Información de entrega:",
    payment: "Así funciona el pago:",
    human: "Te conecto con un agente humano de soporte. Espera un momento — ya compartí tu conversación, así que no tendrás que repetirte.",
    fallback: "Lo siento, no encontré eso en la información de la tienda. ¿Puedes reformularlo o decir el nombre del producto / ID del pedido? También puedes escribir 'human' para hablar con una persona.",
    productNotFound: "No encontré un producto con ese nombre en nuestro catálogo. Prueba con el nombre, la marca o el tipo — por ejemplo 'running shoes', 'earbuds' o 'kurta'.",
    needOrderId: "Comparte tu ID de pedido (por ejemplo ORD1002) y reviso su estado.",
    orderNotFound: "No encontré ese ID de pedido. Revísalo — nuestros pedidos de ejemplo son ORD1001 a ORD1005.",
    compareIntro: "Aquí tienes una comparación rápida de los dos productos:",
    outOfStock: "Lo siento, este producto está agotado.",
    inStock: "En stock",
    size: "Ayuda de tallas: la mayoría de nuestros zapatos son true to size — pide tu talla UK habitual. Para correr, si estás entre dos tallas, pide media talla más.",
    recommend: "Estas son mis mejores recomendaciones para ti:",
  },
};

// ---------------------------------------------------------------- language detection
function detectLanguage(text) {
  const t = text || '';
  if (/[\u0B80-\u0BFF]/.test(t)) return 'ta'; // Tamil script
  if (/[\u0980-\u09FF]/.test(t)) return 'bn'; // Bengali script
  if (/[\u0C00-\u0C7F]/.test(t)) return 'te'; // Telugu script
  if (/[\u0900-\u097F]/.test(t)) {
    // Devanagari: Hindi vs Marathi. Marathi markers: आहे, मला, माझा/माझी, कसे, परत
    if (/(आहे|मला|माझा|माझी|माझं|कसे|कसं|परत|कुठे|साठी|तुमची|शूज)/.test(t)) return 'mr'; // no \b: JS word boundaries are ASCII-only and never match Devanagari
    return 'hi';
  }
  const lower = t.toLowerCase();
  // Spanish keywords (also catches 'hola', 'gracias', accented words)
  if (/\b(hola|gracias|pedido|devoluci[oó]n|reembolso|entrega|env[ií]o|precio|quiero|donde|d[oó]nde|mi pedido|cu[aá]nto|talla)\b/.test(lower)) return 'es';
  // Roman-script Hindi / Marathi (Hinglish): common transliterated words
  if (/\b(mujhe|mera|meri|kaisa|kya|wapsi|refund|order|mala|mazha|kasa|kay|parath)\b/.test(lower) && /\b(mujhe|mera|meri|mala|mazha|kasa)\b/.test(lower)) return 'hi';
  return 'en';
}

// ---------------------------------------------------------------- intent detection
function detectIntent(text) {
  const lower = (text || '').toLowerCase();

  if (/\b(hi|hello|hey|namaste|namaskar|hola|vanakkam)\b/.test(lower) && lower.trim().length < 20) return 'greeting';
  if (/\b(human|agent|representative|executive|call me|talk to (a )?person|talk to someone|real person)\b/.test(lower)
    || /इंसान|मानव|कस्टमर केयर|प्रतिनिधि|एजेंट/.test(text)
    || /माणूस|प्रतिनिधी/.test(text)
    || /\b(agente|humano|persona real)\b/.test(lower)) return 'human';

  // Order tracking — an ORD id, or "track my order"
  if (/ord\d{3,}/i.test(text) || /\b(track|tracking|where is my order|order status|my order)\b/.test(lower)
    || /ऑर्डर.*(कहाँ|कहां|स्टेटस|ट्रैक)/.test(text) || /ஆர்டர்/.test(text) || /\b(mi pedido|rastrear|seguir mi pedido)\b/.test(lower)) return 'order';

  if (/\b(refund|reimburse|money back|refund status)\b/.test(lower) || /रिफंड|रिफ़ंड/.test(text) || /ரீஃபண்ட்|பணம் திரும்ப/.test(text) || /রিফান্ড/.test(text) || /రీఫండ్/.test(text) || /\b(reembolso)\b/.test(lower)) return 'refund';
  if (/\b(return|exchange|replace|return policy)\b/.test(lower) || /वापसी|वापस|रिटर्न/.test(text) || /परत/.test(text) || /திரும்ப/.test(text) || /ফেরত/.test(text) || /రిటర్న్/.test(text) || /\b(devoluci[oó]n|cambio)\b/.test(lower)) return 'return';
  if (/\b(delivery|shipping|dispatch|when will (it|my order) arrive|delivery charge|how long.*deliver)\b/.test(lower) || /डिलीवरी|डिलिव्हरी/.test(text) || /டெலிவரி/.test(text) || /ডেলিভারি/.test(text) || /డెలివరీ/.test(text) || /\b(entrega|env[ií]o)\b/.test(lower)) return 'delivery';
  if (/\b(payment|cod|upi|emi|pay|card|net banking|wallet|payment failed)\b/.test(lower) || /भुगतान|पेमेंट/.test(text) || /பணம்/.test(text) || /\b(pago|pagar|tarjeta)\b/.test(lower)) return 'payment';
  if (/\b(compare|vs\.?|versus|which is better|difference between|which one)\b/.test(lower) || /तुलना/.test(text) || /\b(comparar|cu[aá]l es mejor)\b/.test(lower)) return 'compare';
  // Size / fit help — "what size should I take?", "UK 9 fit", "wide feet"
  if (/\b(size|fit|fitting|uk\s*\d+|wide feet|true to size|half size)\b/.test(lower) || /साइज़|साइज|फिट/.test(text) || /சைஸ்|அளவு/.test(text) || /সাইজ/.test(text) || /సైజు/.test(text) || /\b(talla|calza|ancho)\b/.test(lower)) return 'size';
  // Recommendation — "recommend shoes for running", "best shoes for gym / office"
  if (/\b(recommend|suggest|best (shoe|shoes)|which shoe|good for (running|gym|office|walking|trekking|daily))\b/.test(lower) || /सुझाव|बेस्ट|सुचव|शिफारस/.test(text) || /\b(recomienda|recomendar|mejor(es)? para)\b/.test(lower)
    || /\b(under|below|budget|cheap|cheapest|affordable)\b/.test(lower) && /\b(shoe|shoes|chappal|sandal|boot)\b/.test(lower)) return 'recommend';
  return 'product';
}

// ---------------------------------------------------------------- product matching
const STOP = new Set(['the','a','an','is','it','this','that','what','how','much','does','do','i','want','need','tell','me','about','please','for','in','of','and','or','with','size','price','cost','rs','show','give','your','my','are','there','any','is','it','good','best','can','you','kya','hai','ka','ki','ke','mujhe','batao','bataiye','chahiye','shoe','shoes','footwear','pair','pairs']); // 'shoes' is generic: 'running shoes' must match on 'running', not on 'shoes'
function scoreProduct(p, words) {
  const hay = [p.name, p.brand, p.category, p.gender, p.description, p.material, p.colour, p.sole, p.best_for, Object.values(p.specs || {}).join(' ')].join(' ').toLowerCase();
  let score = 0;
  for (const w of words) {
    if (w.length < 3 || STOP.has(w)) continue;
    if (hay.includes(w)) score += w.length > 5 ? 2 : 1; // longer words count more
  }
  // Exact product-id match wins immediately.
  if (words.includes(p.id.toLowerCase())) score += 20;
  return score;
}
function findProducts(query, products, limit = 3) {
  const words = (query || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  return products
    .map((p) => ({ p, score: scoreProduct(p, words) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function formatProduct(p, t) {
  const stock = p.stock > 0 ? `${t.inStock} (${p.stock} left)` : t.outOfStock;
  return `• ${p.name} (${p.id}) — ₹${p.price} (MRP ₹${p.mrp}) | ★ ${p.rating} (${p.reviews} reviews)\n` +
    `  ${p.description}\n` +
    `  Brand: ${p.brand} | ${p.category} | ${p.gender} | Colour: ${p.colour}\n` +
    `  Material: ${p.material} | Sole: ${p.sole} | Best for: ${p.best_for}\n` +
    `  Sizes: ${p.sizes.join(', ')} | ${stock} | Delivery in ${p.deliveryDays} days | ${p.returnDays}-day return`;
}

// ---------------------------------------------------------------- main entry
function answerQuery(message, data) {
  const products = data.products || loadJson('products.json');
  const orders = data.orders || loadJson('orders.json');
  const policies = data.policies || loadJson('policies.json');
  const lang = detectLanguage(message);
  const t = T[lang] || T.en;
  const intent = detectIntent(message);

  if (intent === 'greeting') return { intent, language: lang, reply: t.greeting, escalate: false };
  if (intent === 'human') return { intent, language: lang, reply: t.human, escalate: true };

  if (intent === 'order') {
    const m = (message || '').match(/ord\d{3,}/i);
    if (!m) return { intent, language: lang, reply: t.needOrderId, escalate: false };
    const order = orders.find((o) => o.id.toLowerCase() === m[0].toLowerCase());
    if (!order) return { intent, language: lang, reply: t.orderNotFound, escalate: false };
    const reply = `Order ${order.id} — ${order.status}\n` +
      `Items: ${order.itemNames.join(', ')}\nTotal: ₹${order.total} | Placed: ${order.placedOn}\n` +
      `${order.tracking}` +
      (order.expectedDelivery ? `\nExpected delivery: ${order.expectedDelivery}` : '') +
      (order.deliveredOn ? `\nDelivered on: ${order.deliveredOn}` : '');
    return { intent, language: lang, reply, orderId: order.id, escalate: false };
  }
  if (intent === 'return') return { intent, language: lang, reply: `${t.return}\n${policies.returns}\n\n${policies.exchange}`, escalate: false };
  if (intent === 'refund') return { intent, language: lang, reply: `${t.refund}\n${policies.refunds}`, escalate: false };
  if (intent === 'delivery') return { intent, language: lang, reply: `${t.delivery}\n${policies.shipping}`, escalate: false };
  if (intent === 'payment') return { intent, language: lang, reply: `${t.payment}\n${policies.payment}`, escalate: false };

  if (intent === 'size') {
    // If they named a shoe, give its fit note; otherwise give the general guide.
    const found = findProducts(message, products, 1);
    const guide = policies.sizeGuide || t.size;
    const wideNote = /wide/.test((message || '').toLowerCase())
      ? '\nWide feet: pick a roomy fit, or go one size up in running and sports shoes.'
      : '';
    if (found.length) {
      const p = found[0].p;
      return { intent, language: lang, reply: `${t.size}${wideNote}\n\n${formatProduct(p, t)}`, products: [p.id], escalate: false };
    }
    return { intent, language: lang, reply: `${t.size}\n${guide}`, escalate: false };
  }
  if (intent === 'recommend') {
    // Match the USE they mention (running / gym / office / daily / trekking / ...)
    // against each shoe's best_for + category, AND a budget if they gave one
    // ("under 5000", "below ₹3000", "budget 4000", "cheap"). Top 3 by rating.
    const lower = (message || '').toLowerCase();
    const uses = ['running', 'gym', 'office', 'daily', 'walking', 'trekking', 'trail', 'party', 'football', 'basketball', 'badminton', 'cricket', 'tennis', 'winter', 'biking', 'skateboarding'];
    const use = uses.find((u) => lower.includes(u)) || 'daily wear';
    const useKey = use === 'daily' ? 'daily wear' : use; // 'daily' alone must match best_for "daily wear" 
    const budgetMatch = lower.match(/(?:under|below|less than|up ?to|budget|max(?:imum)?|within)[^0-9]{0,4}(?:rs\.?|₹)?\s*([0-9][0-9,]{2,})/)
      || lower.match(/(?:rs\.?|₹)\s*([0-9][0-9,]{2,})\s*(?:budget|tak|ke andar|se kam)?/);
    const budget = budgetMatch ? Number(budgetMatch[1].replace(/,/g, '')) : null;
    let pool = products.filter((p) => (p.best_for + ' ' + p.category).toLowerCase().includes(useKey));
    if (budget) pool = pool.filter((p) => p.price <= budget);
    if (!pool.length && budget) {
      // Nothing fits use + budget together: say so, and show the cheapest for that use.
      const cheapest = products
        .filter((p) => (p.best_for + ' ' + p.category).toLowerCase().includes(useKey))
        .sort((a, b) => a.price - b.price).slice(0, 3);
      const reply = `I couldn't find ${use} shoes under ₹${budget.toLocaleString('en-IN')} — the cheapest ${use} shoes start at ₹${cheapest.length ? cheapest[0].price : '—'}. Here they are:\n\n` +
        cheapest.map((p) => formatProduct(p, t)).join('\n\n');
      return { intent, language: lang, reply, products: cheapest.map((p) => p.id), escalate: false };
    }
    const picks = pool.sort((a, b) => b.rating - a.rating).slice(0, 3);
    const label = budget ? `${use} under ₹${budget.toLocaleString('en-IN')}` : use;
    const reply = `${t.recommend} (${label})\n\n` + picks.map((p) => formatProduct(p, t)).join('\n\n');
    return { intent, language: lang, reply, products: picks.map((p) => p.id), escalate: false };
  }

  if (intent === 'compare') {
    const found = findProducts(message, products, 2);
    if (found.length < 2) return { intent, language: lang, reply: t.productNotFound, escalate: true };
    const [a, b] = found.map((x) => x.p);
    const reply = `${t.compareIntro}\n\n${formatProduct(a, t)}\n\n${formatProduct(b, t)}\n\n` +
      `Cheaper: ${a.price <= b.price ? a.name : b.name} (₹${Math.min(a.price, b.price)}). ` +
      `Both have a ${a.returnDays}-day return.`;
    return { intent, language: lang, reply, products: [a.id, b.id], escalate: false };
  }

  // Product question (default)
  const found = findProducts(message, products, 2);
  // Unsure = escalate: the agent says so and offers a human instead of guessing.
  if (!found.length) return { intent: 'product', language: lang, reply: t.fallback, escalate: true };
  const reply = found.map((x) => formatProduct(x.p, t)).join('\n\n');
  return { intent: 'product', language: lang, reply, products: found.map((x) => x.p.id), escalate: false };
}

// ---------------------------------------------------------------- live (Gemini) entry
// answerQueryLive() — same grounding as answerQuery(), plus an optional
// Gemini rewrite. Gemini is used ONLY when:
//   - GEMINI_API_KEY is set, AND
//   - the rule engine did NOT escalate (it found a real answer), AND
//   - the intent is not a fixed flow (greeting / human handoff).
// Unknown queries still escalate — Gemini is never asked to guess, because
// with no matched product there is nothing grounded to rewrite.
// The returned object is answerQuery()'s result plus `source`:
// 'gemini' when the reply was rewritten, 'rule-based' otherwise.
async function answerQueryLive(message, data) {
  const base = answerQuery(message, data);
  if (base.escalate || base.intent === 'greeting' || base.intent === 'human' || !isGeminiConfigured()) {
    return { ...base, source: 'rule-based' };
  }
  const products = data.products || loadJson('products.json');
  const orders = data.orders || loadJson('orders.json');
  const policies = data.policies || loadJson('policies.json');
  const matched = (base.products || [])
    .map((id) => products.find((p) => p.id === id))
    .filter(Boolean);
  const order = base.orderId ? orders.find((o) => o.id === base.orderId) : null;
  const rewritten = await rewriteReply({
    message, language: base.language, intent: base.intent,
    ruleReply: base.reply, products: matched, policies, order,
  });
  if (!rewritten) return { ...base, source: 'rule-based' };
  return { ...base, reply: rewritten, source: 'gemini' };
}

module.exports = { answerQuery, answerQueryLive, detectLanguage, detectIntent, findProducts, T, loadJson };
