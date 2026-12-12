import type {
  FieldParcel,
  LanguageCode,
  NotificationItem,
  PlatformSettings,
} from '../types';

export const COMMON_CROPS = [
  'Paddy',
  'Sugarcane',
  'Ragi (Finger Millet)',
  'Maize',
  'Cotton',
  'Wheat',
  'Groundnut',
  'Turmeric',
  'Banana',
  'Vegetables',
] as const;

export const GROWTH_STAGES = [
  'Land Preparation / Sowing',
  'Seedling / Germination',
  'Vegetative Growth',
  'Flowering / Panicle Initiation',
  'Grain Filling / Fruiting',
  'Maturity / Harvest Ready',
] as const;

// Never preload hardcoded demonstration farms; real farmer-entered farms load from Supabase.
export const INITIAL_FIELDS: FieldParcel[] = [];

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [];

export const INITIAL_SETTINGS: PlatformSettings = {
  accountName: 'EARTHWORM 2.0 Farmer Account',
  agronomistContact: '',
  refreshFrequency: 'Every Sentinel-2 Pass (5 days)',
};

export const LANGUAGE_OPTIONS: { code: LanguageCode; label: string; short: string }[] = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'kn', label: 'ಕನ್ನಡ (Kannada)', short: 'KN' },
  { code: 'hi', label: 'हिन्दी (Hindi)', short: 'HI' },
  { code: 'te', label: 'తెలుగు (Telugu)', short: 'TE' },
  { code: 'ta', label: 'தமிழ் (Tamil)', short: 'TA' },
];

export interface LocalizedStrings {
  appSubtitle: string;
  welcomePrefix: string;
  demoBadge: string;
  navDashboard: string;
  navMyFarm: string;
  navIrrigation: string;
  navFertilizer: string;
  navProtection: string;
  navResidue: string;
  navProfile: string;
  regTitle: string;
  regSubtitle: string;
  farmerName: string;
  mobileNumber: string;
  village: string;
  district: string;
  preferredLanguage: string;
  farmName: string;
  basicFarmDetails: string;
  continueToMap: string;
  skipDemo: string;
  mapStepTitle: string;
  mapStepSubtitle: string;
  useCurrentLocation: string;
  searchMap: string;
  saveAndOpenDashboard: string;
  advisoryTitle: string;
  advisoryBody: string;
  refreshSatellite: string;
  fourFeaturesHeading: string;
  irrigationDesc: string;
  fertilizerDesc: string;
  protectionDesc: string;
  residueDesc: string;
  openFeature: string;
  uploadCropPhoto: string;
}

export const LOCALIZED_STRINGS: Record<LanguageCode, LocalizedStrings> = {
  en: {
    appSubtitle: 'Simple Sustainable Farming Platform',
    welcomePrefix: 'Welcome',
    demoBadge: 'DEMONSTRATION DATA',
    navDashboard: 'Dashboard',
    navMyFarm: 'My Farm & Map',
    navIrrigation: 'Sustainable Irrigation',
    navFertilizer: 'Fertilizer Management',
    navProtection: 'Crop Protection',
    navResidue: 'Crop Residue',
    navProfile: 'Farmer Profile',
    regTitle: 'Farmer Registration',
    regSubtitle:
      'Enter your details and farm name to get started with EARTHWORM 2.0.',
    farmerName: 'Farmer Name',
    mobileNumber: 'Mobile Number',
    village: 'Village',
    district: 'District',
    preferredLanguage: 'Preferred Language',
    farmName: 'Farm Name',
    basicFarmDetails: 'Basic Farm Details (soil type, water source, notes)',
    continueToMap: 'Continue to Farm Map',
    skipDemo: 'Preview with sample farm (Demo)',
    mapStepTitle: 'Mark Your Farm Location & Boundary',
    mapStepSubtitle:
      'Use GPS or search your village on OpenStreetMap, then tap the corners of your field to outline its boundary.',
    useCurrentLocation: 'Use My Current Location',
    searchMap: 'Search Location',
    saveAndOpenDashboard: 'Save Farm & Open Dashboard',
    advisoryTitle: 'Irrigation Advisory',
    advisoryBody:
      'Review satellite vegetation indicators and local rainfall forecast before deciding whether irrigation is needed.',
    refreshSatellite: 'Refresh Satellite Data',
    fourFeaturesHeading: 'Four Farming Tools',
    irrigationDesc: 'Satellite crop vigour, rainfall forecast & irrigation guidance',
    fertilizerDesc: 'Enter NPK & pH values or attach soil report for nutrient guidance',
    protectionDesc: 'Upload or take a crop leaf photo for basic symptom check & safe IPM tips',
    residueDesc: 'Simple zero-burn options like mulching, composting & reuse',
    openFeature: 'Open',
    uploadCropPhoto: 'Upload Crop Image / Take Photo',
  },
  kn: {
    appSubtitle: 'ಸರಳ ಸುಸ್ಥಿರ ಕೃಷಿ ವೇದಿಕೆ',
    welcomePrefix: 'ಸ್ವಾಗತ',
    demoBadge: 'ಪ್ರದರ್ಶನ ಡೇಟಾ',
    navDashboard: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    navMyFarm: 'ನನ್ನ ಹೊಲ ಮತ್ತು ನಕ್ಷೆ',
    navIrrigation: 'ಸುಸ್ಥಿರ ನೀರಾವರಿ',
    navFertilizer: 'ಗೊಬ್ಬರ ನಿರ್ವಹಣೆ',
    navProtection: 'ಬೆಳೆ ರಕ್ಷಣೆ',
    navResidue: 'ಬೆಳೆ ತ್ಯಾಜ್ಯ ನಿರ್ವಹಣೆ',
    navProfile: 'ರೈತರ ವಿವರ',
    regTitle: 'ರೈತರ ನೋಂದಣಿ',
    regSubtitle: 'EARTHWORM 2.0 ಪ್ರಾರಂಭಿಸಲು ನಿಮ್ಮ ಮತ್ತು ಹೊಲದ ವಿವರಗಳನ್ನು ನಮೂದಿಸಿ.',
    farmerName: 'ರೈತರ ಹೆಸರು',
    mobileNumber: 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
    village: 'ಗ್ರಾಮ',
    district: 'ಜಿಲ್ಲೆ',
    preferredLanguage: 'ಆದ್ಯತೆಯ ಭಾಷೆ',
    farmName: 'ಹೊಲದ ಹೆಸರು',
    basicFarmDetails: 'ಹೊಲದ ಮೂಲ ವಿವರ (ಮಣ್ಣಿನ ಪ್ರಕಾರ, ನೀರಿನ ಮೂಲ)',
    continueToMap: 'ಹೊಲದ ನಕ್ಷೆಗೆ ಮುಂದುವರಿಯಿರಿ',
    skipDemo: 'ಮಾದರಿ ಹೊಲದೊಂದಿಗೆ ನೋಡಿ (ಡೆಮೊ)',
    mapStepTitle: 'ನಿಮ್ಮ ಹೊಲದ ಸ್ಥಳ ಮತ್ತು ಗಡಿ ಗುರುತಿಸಿ',
    mapStepSubtitle:
      'GPS ಬಳಸಿ ಅಥವಾ ನಿಮ್ಮ ಗ್ರಾಮವನ್ನು ಹುಡುಕಿ, ನಂತರ ಹೊಲದ ಮೂಲೆಗಳನ್ನು ನಕ್ಷೆಯಲ್ಲಿ ಟ್ಯಾಪ್ ಮಾಡಿ.',
    useCurrentLocation: 'ನನ್ನ ಪ್ರಸ್ತುತ ಸ್ಥಳ ಬಳಸಿ (GPS)',
    searchMap: 'ಸ್ಥಳ ಹುಡುಕಿ',
    saveAndOpenDashboard: 'ಹೊಲ ಉಳಿಸಿ ಮತ್ತು ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ತೆರೆಯಿರಿ',
    advisoryTitle: 'ನೀರಾವರಿ ಸಲಹೆ',
    advisoryBody:
      'ನೀರಾವರಿ ಅಗತ್ಯವಿದೆಯೇ ಎಂದು ನಿರ್ಧರಿಸುವ ಮೊದಲು ಉಪಗ್ರಹ ಸೂಚ್ಯಂಕಗಳು ಮತ್ತು ಮಳೆ ಮುನ್ಸೂಚನೆ ಪರಿಶೀಲಿಸಿ.',
    refreshSatellite: 'ಉಪಗ್ರಹ ಡೇಟಾ ರಿಫ್ರೆಶ್ ಮಾಡಿ',
    fourFeaturesHeading: 'ನಾಲ್ಕು ಕೃಷಿ ಸೇವೆಗಳು',
    irrigationDesc: 'ಉಪಗ್ರಹ ಬೆಳೆ ಆರೋಗ್ಯ, ಮಳೆ ಮಾಹಿತಿ ಮತ್ತು ನೀರಾವರಿ ಸಲಹೆ',
    fertilizerDesc: 'NPK ಮತ್ತು pH ಮೌಲ್ಯಗಳನ್ನು ನಮೂದಿಸಿ ಅಥವಾ ಮಣ್ಣಿನ ವರದಿ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ',
    protectionDesc: 'ಎಲೆ/ಬೆಳೆ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಮತ್ತು ಸುರಕ್ಷಿತ IPM ಸಲಹೆ ಪಡೆಯಿರಿ',
    residueDesc: 'ಸುಡುವುದರ ಬದಲು ಮಲ್ಚಿಂಗ್, ಕಾಂಪೋಸ್ಟ್ ಮತ್ತು ಮರುಬಳಕೆ ಮಾರ್ಗಗಳು',
    openFeature: 'ತೆರೆಯಿರಿ',
    uploadCropPhoto: 'ಬೆಳೆ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ / ಫೋಟೋ ತೆಗೆಯಿರಿ',
  },
  hi: {
    appSubtitle: 'सरल टिकाऊ कृषि मंच',
    welcomePrefix: 'स्वागत है',
    demoBadge: 'प्रदर्शन डेटा',
    navDashboard: 'डैशबोर्ड',
    navMyFarm: 'मेरा खेत और नक्शा',
    navIrrigation: 'टिकाऊ सिंचाई',
    navFertilizer: 'उर्वरक प्रबंधन',
    navProtection: 'फसल सुरक्षा',
    navResidue: 'फसल अवशेष प्रबंधन',
    navProfile: 'किसान प्रोफ़ाइल',
    regTitle: 'किसान पंजीकरण',
    regSubtitle: 'EARTHWORM 2.0 शुरू करने के लिए अपना और खेत का विवरण भरें।',
    farmerName: 'किसान का नाम',
    mobileNumber: 'मोबाइल नंबर',
    village: 'गाँव',
    district: 'जिला',
    preferredLanguage: 'पसंदीदा भाषा',
    farmName: 'खेत का नाम',
    basicFarmDetails: 'खेत का बुनियादी विवरण (मिट्टी, पानी का स्रोत)',
    continueToMap: 'खेत के नक्शे पर जाएँ',
    skipDemo: 'नमूना खेत देखें (डेमो)',
    mapStepTitle: 'अपने खेत का स्थान और सीमा चिह्नित करें',
    mapStepSubtitle:
      'GPS का उपयोग करें या अपने गाँव को खोजें, फिर खेत की सीमा बनाने के लिए नक्शे पर बिंदु लगाएँ।',
    useCurrentLocation: 'मेरा वर्तमान स्थान उपयोग करें',
    searchMap: 'स्थान खोजें',
    saveAndOpenDashboard: 'खेत सहेजें और डैशबोर्ड खोलें',
    advisoryTitle: 'सिंचाई सलाह',
    advisoryBody:
      'सिंचाई का निर्णय लेने से पहले उपग्रह संकेतकों और स्थानीय वर्षा पूर्वानुमान की जांच करें।',
    refreshSatellite: 'सैटेलाइट डेटा रिफ्रेश करें',
    fourFeaturesHeading: 'चार मुख्य कृषि सुविधाएँ',
    irrigationDesc: 'उपग्रह फसल सूचकांक, वर्षा पूर्वानुमान और सिंचाई सलाह',
    fertilizerDesc: 'NPK और pH मान दर्ज करें या मिट्टी रिपोर्ट अपलोड करें',
    protectionDesc: 'फसल/पत्ती की फोटो अपलोड करें और सुरक्षित IPM सुझाव पाएं',
    residueDesc: 'पराली जलाने के बजाय मल्चिंग, कम्पोस्ट और पुन: उपयोग विकल्प',
    openFeature: 'खोलें',
    uploadCropPhoto: 'फसल की तस्वीर अपलोड करें / फोटो लें',
  },
  te: {
    appSubtitle: 'సులభమైన సుస్థిర వ్యవసాయ వేదిక',
    welcomePrefix: 'స్వాగతం',
    demoBadge: 'ప్రదర్శన డేటా',
    navDashboard: 'డాష్‌బోర్డ్',
    navMyFarm: 'నా పొలం & మ్యాప్',
    navIrrigation: 'సుస్థిర నీటిపారుదల',
    navFertilizer: 'ఎరువుల నిర్వహణ',
    navProtection: 'పంట రక్షణ',
    navResidue: 'పంట అవశేషాలు',
    navProfile: 'రైతు ప్రొఫైల్',
    regTitle: 'రైతు నమోదు',
    regSubtitle: 'EARTHWORM 2.0 ప్రారంభించడానికి మీ మరియు పొలం వివరాలను నమోదు చేయండి.',
    farmerName: 'రైతు పేరు',
    mobileNumber: 'మొబైల్ నంబర్',
    village: 'గ్రామం',
    district: 'జిల్లా',
    preferredLanguage: 'ఇష్టమైన భాష',
    farmName: 'పొలం పేరు',
    basicFarmDetails: 'పొలం ప్రాథమిక వివరాలు (నేల రకం, నీటి వనరు)',
    continueToMap: 'పొలం మ్యాప్‌కు వెళ్లండి',
    skipDemo: 'నమూనా పొలం చూడండి (డెమో)',
    mapStepTitle: 'మీ పొలం స్థానం మరియు సరిహద్దును గుర్తించండి',
    mapStepSubtitle:
      'GPS ఉపయోగించండి లేదా మీ గ్రామాన్ని వెతకండి, ఆపై మ్యాప్‌లో పొలం మూలలను నొక్కండి.',
    useCurrentLocation: 'నా ప్రస్తుత స్థానం ఉపయోగించండి',
    searchMap: 'స్థలం వెతకండి',
    saveAndOpenDashboard: 'పొలం సేవ్ చేసి డాష్‌బోర్డ్ తెరవండి',
    advisoryTitle: 'నీటిపారుదల సలహా',
    advisoryBody:
      'నీటిపారుదల నిర్ణయం తీసుకునే ముందు ఉపగ్రహ సూచికలు మరియు వర్షపాత అంచనాను తనిఖీ చేయండి.',
    refreshSatellite: 'ఉపగ్రహ డేటా రిఫ్రెష్ చేయండి',
    fourFeaturesHeading: 'నాలుగు వ్యవసాయ సాధనాలు',
    irrigationDesc: 'ఉపగ్రహ పంట ఆరోగ్యం, వర్షపాత అంచనా & నీటిపారుదల సలహా',
    fertilizerDesc: 'NPK & pH విలువలు నమోదు చేయండి లేదా మట్టి నివేదిక అప్‌లోడ్ చేయండి',
    protectionDesc: 'పంట ఆకు ఫోటో అప్‌లోడ్ చేసి సురక్షిత IPM సూచనలు పొందండి',
    residueDesc: 'కాల్చకుండా మల్చింగ్, కంపోస్టింగ్ మరియు పునర్వినియోగ మార్గాలు',
    openFeature: 'తెరవండి',
    uploadCropPhoto: 'పంట ఫోటో అప్‌లోడ్ చేయండి / ఫోటో తీయండి',
  },
  ta: {
    appSubtitle: 'எளிய நிலையான விவசாய தளம்',
    welcomePrefix: 'வணக்கம்',
    demoBadge: 'மாதிரி தரவு',
    navDashboard: 'முகப்பு',
    navMyFarm: 'என் வயல் & வரைபடம்',
    navIrrigation: 'நிலையான நீர்ப்பாசனம்',
    navFertilizer: 'உர மேலாண்மை',
    navProtection: 'பயிர் பாதுகாப்பு',
    navResidue: 'பயிர் எச்சம் மேலாண்மை',
    navProfile: 'விவசாயி விவரம்',
    regTitle: 'விவசாயி பதிவு',
    regSubtitle: 'EARTHWORM 2.0 தொடங்க உங்கள் மற்றும் வயல் விவரங்களை உள்ளிடவும்.',
    farmerName: 'விவசாயி பெயர்',
    mobileNumber: 'கைபேசி எண்',
    village: 'கிராமம்',
    district: 'மாவட்டம்',
    preferredLanguage: 'விருப்ப மொழி',
    farmName: 'வயலின் பெயர்',
    basicFarmDetails: 'வயல் அடிப்படை விவரங்கள் (மண் வகை, நீர் ஆதாரம்)',
    continueToMap: 'வயல் வரைபடத்திற்கு தொடரவும்',
    skipDemo: 'மாதிரி வயலைப் பார்க்கவும் (டெமோ)',
    mapStepTitle: 'உங்கள் வயல் இருப்பிடம் & எல்லையைக் குறிக்கவும்',
    mapStepSubtitle:
      'GPS பயன்படுத்தவும் அல்லது கிராமத்தைத் தேடவும்; பின்னர் வயல் மூலைகளை வரைபடத்தில் தொடவும்.',
    useCurrentLocation: 'என் தற்போதைய இருப்பிடத்தைப் பயன்படுத்து',
    searchMap: 'இடத்தைத் தேடு',
    saveAndOpenDashboard: 'வயலைச் சேமித்து முகப்பைத் திற',
    advisoryTitle: 'நீர்ப்பாசன ஆலோசனை',
    advisoryBody:
      'நீர்ப்பாசனம் தேவையா என்பதை தீர்மானிக்கும் முன் செயற்கைக்கோள் குறியீடுகள் மற்றும் மழை முன்னறிவிப்பை சரிபார்க்கவும்.',
    refreshSatellite: 'செயற்கைக்கோள் தரவை புதுப்பி',
    fourFeaturesHeading: 'நான்கு விவசாய கருவிகள்',
    irrigationDesc: 'செயற்கைக்கோள் பயிர் வளர்ச்சி, மழை தகவல் & நீர்ப்பாசன ஆலோசனை',
    fertilizerDesc: 'NPK & pH மதிப்புகளை உள்ளிடவும் அல்லது மண் அறிக்கையை பதிவேற்றவும்',
    protectionDesc: 'பயிர் இலை புகைப்படத்தை பதிவேற்றி பாதுகாப்பான IPM வழிகாட்டல் பெறுக',
    residueDesc: 'எரிப்பதற்கு பதிலாக மூடாக்கு, உரமாக்கல் & மறுபயன்பாடு',
    openFeature: 'திற',
    uploadCropPhoto: 'பயிர் படத்தை பதிவேற்று / புகைப்படம் எடு',
  },
};
