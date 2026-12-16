// =====================================================================
//  Configuration du site — à compléter (voir README, étape 3)
// =====================================================================
export const CONFIG = {
  // Supabase > Project Settings > API : « Project URL » et clé « anon public »
  SUPABASE_URL: 'https://ubvtigfxptkiioykhexh.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVidnRpZ2Z4cHRraWlveWtoZXhoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUzOTU3NDAsImV4cCI6MjExMDk3MTc0MH0.0VtDSrmOkksC20c-McUSqm7GQSy6BT31__UDBPxFJdI',

  // Affichage
  // Fonctions qui appellent l'IA (fonction Supabase « corriger » + clé ANTHROPIC_API_KEY) :
  // indices et corrigés générés, « Expliquer davantage », « Autre méthode », « Vérifier ma réponse »,
  // import d'énoncé par photo. Passe à true une fois la clé enregistrée dans les secrets Supabase.
  IA: false,

  // Colleur virtuel (fonction Supabase « colleur » + une clé gratuite GEMINI_API_KEY, GROQ_API_KEY ou MISTRAL_API_KEY).
  // Passe à true une fois la clé enregistrée dans les secrets Supabase et la fonction déployée.
  COLLEUR: true,

  // Concours blancs payants : lien de paiement Stripe (Payment Link, paiement unique) — vide tant qu'il n'est pas créé.
  // Le site ajoute ?client_reference_id=<utilisateur> ; le webhook « stripe-webhook » active 1 an d'accès.
  // Tant que c'est false, la rubrique n'est visible que pour le compte prof/admin (aperçu privé).
  CONCOURS_PUBLIC: false,
  STRIPE_LINK: '',
  PRIX_CONCOURS: '5 €',

  NOM_PROF: 'BEN YAKHLEF IBRAHIM',
  NOM_SITE: 'Colle express',
  SOUS_TITRE: 'Classes préparatoires MP · Maths & Physique-Chimie',

  // Adresse qui reçoit les sujets d'oraux envoyés par les élèves (formulaire « Enrichir la plateforme »).
  // Au premier envoi, FormSubmit envoie un e-mail d'activation à cette adresse : clique sur « Activate Form ».
  ENVOI_EMAIL: 'ibrahimben930@gmail.com',

  // Présentation « À propos » (page de connexion + onglet À propos) — modifie librement ces textes.
  PRESENTATION: {
    initiales: 'IB',
    accroche: 'Élève ingénieur en 1re année à l’ENSEEIHT (Sciences du Numérique), Toulouse.',
    texte: [
      'Je m’appelle Ibrahim Ben Yakhlef. Je suis élève ingénieur en première année à l’ENSEEIHT, à Toulouse, dans le département Sciences du Numérique, après un baccalauréat Sciences Mathématiques obtenu avec la mention Très bien, puis deux années de classes préparatoires MPSI et MP au lycée Omar Ibn Abdelaziz, à Oujda.',
      'J’ai créé Colle express pour vous faire travailler comme en colle : des exercices courts et ciblés, des indices progressifs plutôt que la solution toute faite, et un corrigé détaillé une fois que vous avez vraiment cherché. C’est la méthode qui m’a le plus fait progresser pendant ma prépa.',
      'Un conseil, le plus important : pour réussir, il faut travailler. Quelles que soient vos ressources et quel que soit votre professeur, rien ne remplace le travail personnel. Prenez l’initiative : attaquez les exercices vous-même, cherchez, bloquez, recommencez. C’est en résolvant par vous-même que vous progressez, pas en lisant des corrigés.',
    ],
    // Parcours, du plus récent au plus ancien.
    parcours: [
      {quand: 'Aujourd’hui', quoi: 'ENSEEIHT — 1re année, Sciences du Numérique', ou: 'Informatique, logique formelle, mathématiques appliquées, signal et image, allemand LV2', ic: 'cap'},
      {quand: 'CPGE — 2e année', quoi: 'Classe préparatoire MP', ou: 'Lycée Omar Ibn Abdelaziz, Oujda', ic: 'book'},
      {quand: 'CPGE — 1re année', quoi: 'Classe préparatoire MPSI', ou: 'Lycée Omar Ibn Abdelaziz, Oujda', ic: 'sigma'},
      {quand: 'Lycée', quoi: 'Baccalauréat Sciences Mathématiques — mention Très bien', ou: '', ic: 'pen'},
    ],
    pourquoi: [
      'Des énoncés de type oral, classés par niveau : CCINP, Mines-Centrale, X-ENS.',
      'Des réponses sur l’honneur, notées sur 20 par les membres de ton groupe.',
      'Des indices progressifs plutôt que la réponse, puis un corrigé détaillé.',
      'Un suivi personnel pour savoir quoi retravailler.',
    ],
    email: 'ibrahimben930@gmail.com',
    telephone: '+33 7 53 14 48 54',
  },
};
// Tant que SUPABASE_URL est vide, le site fonctionne en « mode démonstration »
// (données enregistrées dans le navigateur, pas de correction par l'IA).
