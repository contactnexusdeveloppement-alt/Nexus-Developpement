import { useState, useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { trackEvent } from "@/lib/analytics";
import FormConfirmation from "@/components/FormConfirmation";
import { quoteOptions, SERVICES_WITH_OPTIONS } from "@/data/options";
import { motion } from "framer-motion";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Send,
  Sparkles,
  Globe,
  Smartphone,
  Zap,
  Palette,
  PenTool,
  LayoutTemplate,
  ShoppingCart,
} from "lucide-react";

import { CONTACT_EMAIL, CONTACT_PHONE, SEND_FAILED_MESSAGE } from "@/data/company";
const REQUEST_TIMEOUT_MS = 15_000;

// Limites alignées sur la validation serveur (api/send-quote.ts)
const NAME_MAX = 100;
const EMAIL_MAX = 254;
const PHONE_MAX = 30;
const DETAILS_MAX = 5000;
const PHONE_REGEX = /^[\d+\s().-]{6,30}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Même règle que PHONE_REGEX, écrite pour l'attribut HTML `pattern` (compilé avec le
// flag "v" par les navigateurs : parenthèses, point et tiret doivent être échappés).
const PHONE_PATTERN = "[\\d+\\s\\(\\)\\.\\-]{6,30}";
const PHONE_HINT = "Chiffres, espaces, +, (), - (6 à 30 caractères)";

const businessTypes = [
  "Pizzeria / Restaurant",
  "Salon de coiffure / Esthétique",
  "E-commerce",
  "Coach / Consultant",
  "Artisan / Métier manuel",
  "Professionnel libéral",
  "Startup / Tech",
  "Autre"
];

const serviceTypes = [
  { id: "website", label: "Création d'un site web", icon: Globe, description: "Vitrine ou complet" },
  { id: "ecommerce", label: "Site e-commerce", icon: ShoppingCart, description: "Boutique en ligne" },
  { id: "webapp", label: "Application web", icon: LayoutTemplate, description: "SaaS ou outil métier" },
  { id: "mobile", label: "Application mobile", icon: Smartphone, description: "iOS & Android" },
  { id: "automation", label: "Automatisation", icon: Zap, description: "Gain de temps" },
  { id: "logo", label: "Création de logo", icon: PenTool, description: "Identité forte" },
  { id: "branding", label: "Branding complet", icon: Palette, description: "Charte graphique" },
  { id: "custom", label: "Sur mesure", icon: Sparkles, description: "Projet spécifique" }
];

type FieldName = "name" | "email" | "phone" | "projectDetails" | "services" | "consentGiven";
type FieldErrors = Partial<Record<FieldName, string>>;
type ApiErrorBody = { error?: unknown; code?: unknown; field?: unknown } | null;

const FIELD_ORDER: FieldName[] = ["name", "email", "phone", "projectDetails", "services", "consentGiven"];

const isFieldName = (value: unknown): value is FieldName =>
  typeof value === "string" && (FIELD_ORDER as string[]).includes(value);

// Codes d'erreur serveur qui désignent directement un champ
const FIELD_BY_CODE: Partial<Record<string, FieldName>> = {
  invalid_name: "name",
  invalid_email: "email",
  invalid_phone: "phone",
  invalid_service: "services",
};

const DEFAULT_FIELD_MESSAGES: Record<FieldName, string> = {
  name: `Indiquez votre nom (${NAME_MAX} caractères maximum).`,
  email: "Adresse email invalide.",
  phone: `Numéro invalide. ${PHONE_HINT}.`,
  services: "Sélectionnez au moins un service parmi la liste.",
  projectDetails: `La description ne doit pas dépasser ${DETAILS_MAX.toLocaleString("fr-FR")} caractères.`,
  consentGiven: "Cochez cette case pour que nous puissions vous répondre.",
};

const codeFromStatus = (status: number): string => {
  switch (status) {
    case 413:
      return "payload_too_large";
    case 429:
      return "rate_limited";
    case 502:
      return "upstream_error";
    case 503:
      return "not_configured";
    default:
      return "unknown";
  }
};

const readString = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

const describedBy = (...ids: Array<string | false | undefined>) => ids.filter(Boolean).join(" ") || undefined;

const FieldError = ({ id, message }: { id: string; message?: string }) =>
  message ? (
    <p id={id} className="flex items-start gap-1.5 text-sm text-red-400" aria-live="polite">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  ) : null;

// Helper function to generate pre-filled message based on category and plan
const generatePrefilledMessage = (category: string, planName: string): string => {
  const messages: Record<string, string> = {
    sites: `Bonjour,\n\nJe suis intéressé(e) par votre offre ${planName} pour la création d'un site vitrine. J'aimerais discuter de mon projet avec vous.\n\nPouvons-nous en discuter ?`,
    automatisation: `Bonjour,\n\nJe souhaiterais automatiser certains processus dans mon entreprise. Votre offre ${planName} semble correspondre à mes besoins.\n\nPouvons-nous en discuter ?`,
    webapp: `Bonjour,\n\nJ'ai un projet d'application web et votre offre ${planName} m'intéresse particulièrement.\n\nPouvons-nous en discuter ?`,
    ecommerce: `Bonjour,\n\nJe souhaite créer une boutique en ligne avec votre offre ${planName}.\n\nPouvons-nous en discuter ?`,
    mobile: `Bonjour,\n\nJ'ai besoin d'une application mobile et votre formule ${planName} correspond à mes attentes.\n\nPouvons-nous en discuter ?`,
    identite: `Bonjour,\n\nJ'ai besoin de développer l'identité visuelle de ma marque avec votre pack ${planName}.\n\nPouvons-nous en discuter ?`,
    custom: `Bonjour,\n\nJ'ai un besoin spécifique qui ne rentre pas exactement dans vos offres standard. J'aimerais discuter d'une solution sur-mesure adaptée à mon projet.\n\nPouvons-nous en discuter ?`
  };
  return messages[category] || `Bonjour,\n\nJe suis intéressé(e) par votre offre ${planName}.\n\nPouvons-nous en discuter ?`;
};

// Helper function to map category to service ID
const getCategoryServiceId = (category: string, planName: string): string => {
  const mapping: Record<string, string> = {
    sites: "website",
    automatisation: "automation",
    webapp: "webapp",
    ecommerce: "ecommerce",
    mobile: "mobile",
    identite: planName.toLowerCase().includes("branding") ? "branding" : "logo"
  };
  return mapping[category] || "custom";
};

const initialFormData = {
  name: "",
  email: "",
  phone: "",
  businessType: "",
  services: [] as string[],
  options: [] as string[],
  projectDetails: "",
  budget: "",
  timeline: "",
  consentGiven: false,
  // Honeypot anti-spam : doit rester vide (rempli uniquement par les robots)
  website: "",
};

type FormState = typeof initialFormData;

const validateClient = (data: FormState): FieldErrors => {
  const errors: FieldErrors = {};
  const name = data.name.trim();
  const email = data.email.trim();
  const phone = data.phone.trim();

  if (!name) errors.name = "Indiquez votre nom.";
  else if (name.length > NAME_MAX) errors.name = `Le nom ne doit pas dépasser ${NAME_MAX} caractères.`;

  if (!email) errors.email = "Indiquez votre adresse email.";
  else if (email.length > EMAIL_MAX || !EMAIL_REGEX.test(email)) errors.email = DEFAULT_FIELD_MESSAGES.email;

  if (phone && !PHONE_REGEX.test(phone)) errors.phone = DEFAULT_FIELD_MESSAGES.phone;

  // Une phrase suffit ; elle devient facultative quand un service est déjà choisi
  // (carte tarif ou page service). Même règle côté serveur.
  if (!data.projectDetails.trim() && data.services.length === 0) {
    errors.projectDetails = "Dites-nous en une phrase ce dont vous avez besoin.";
  } else if (data.projectDetails.length > DETAILS_MAX) {
    errors.projectDetails = DEFAULT_FIELD_MESSAGES.projectDetails;
  }

  if (!data.consentGiven) errors.consentGiven = DEFAULT_FIELD_MESSAGES.consentGiven;

  return errors;
};

const inputClass =
  "bg-slate-800/50 border-white/10 text-white placeholder:text-blue-200/50 focus:border-blue-400/50 focus:bg-slate-800/80 transition-all h-11";
const inputErrorClass = "border-red-400/60 focus:border-red-400";

interface QuoteFormProps {
  /** Service présélectionné (id de serviceTypes), utilisé sur les pages services. */
  defaultService?: string;
}

const QuoteForm = ({ defaultService }: QuoteFormProps) => {
  const { toast, dismiss } = useToast();
  const [searchParams] = useSearchParams();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const emptyForm: FormState = defaultService
    ? { ...initialFormData, services: [defaultService] }
    : initialFormData;
  const [formData, setFormData] = useState<FormState>(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  // Message lu par les lecteurs d'écran (zone aria-live toujours présente dans le DOM)
  const [statusMessage, setStatusMessage] = useState("");
  // Précisions facultatives (service, options, budget, délai), repliées par défaut
  const [showMore, setShowMore] = useState(false);
  // Demande envoyée : remplace le formulaire tant que le visiteur n'en refait pas une
  const [sent, setSent] = useState<{ email: string; services: string } | null>(null);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const detailsRef = useRef<HTMLTextAreaElement>(null);
  const servicesRef = useRef<HTMLFieldSetElement>(null);
  const consentRef = useRef<HTMLButtonElement>(null);

  // Pre-fill form from URL parameters
  useEffect(() => {
    const category = searchParams.get("category");
    const plan = searchParams.get("plan");

    if (category && plan) {
      const serviceId = getCategoryServiceId(category, plan);
      const message = generatePrefilledMessage(category, plan);

      setFormData(prev => ({
        ...prev,
        services: [serviceId],
        projectDetails: message
      }));
      setSent(null);

      // Retire les paramètres de l'URL sans passer par le routeur : setSearchParams
      // déclencherait une navigation qui perd l'ancre #devis (et donc le scroll).
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.hash);
    }
  }, [searchParams]);

  const clearFieldError = (field: FieldName) => {
    setFieldErrors(prev => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const updateField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setFormData(prev => ({ ...prev, [key]: value }));
    if (isFieldName(key)) clearFieldError(key);
  };

  const handleServiceToggle = (serviceId: string) => {
    setFormData(prev => ({
      ...prev,
      services: prev.services.includes(serviceId)
        ? prev.services.filter(s => s !== serviceId)
        : [...prev.services, serviceId]
    }));
    clearFieldError("services");
    clearFieldError("projectDetails");
  };

  const handleOptionToggle = (optionId: string) => {
    setFormData(prev => ({
      ...prev,
      options: prev.options.includes(optionId)
        ? prev.options.filter(o => o !== optionId)
        : [...prev.options, optionId]
    }));
  };

  const selectedServiceLabels = serviceTypes
    .filter(service => formData.services.includes(service.id))
    .map(service => service.label)
    .join(", ");
  const showOptions = formData.services.some(s => SERVICES_WITH_OPTIONS.includes(s));

  const focusField = (field: FieldName) => {
    const target: HTMLElement | null | undefined =
      field === "name" ? nameRef.current
        : field === "email" ? emailRef.current
          : field === "phone" ? phoneRef.current
            : field === "projectDetails" ? detailsRef.current
              : field === "consentGiven" ? consentRef.current
                : servicesRef.current?.querySelector<HTMLButtonElement>("button");
    target?.focus();
  };

  const showFieldErrors = (errors: FieldErrors) => {
    const first = FIELD_ORDER.find(field => errors[field]);
    if (!first) return false;
    const count = FIELD_ORDER.filter(field => errors[field]).length;
    setFieldErrors(errors);
    if (first === "services") setShowMore(true);
    setStatusMessage(
      `${count > 1 ? `Le formulaire contient ${count} erreurs.` : "Le formulaire contient une erreur."} ${errors[first]}`,
    );
    focusField(first);
    return true;
  };

  const handleApiError = (status: number, body: ApiErrorBody) => {
    // `error` n'est affiché que si le serveur renvoie aussi un `code` (contrat actuel :
    // message français affichable). Sinon on retombe sur nos messages par statut HTTP.
    const code = readString(body?.code) ?? codeFromStatus(status);
    const serverMessage = readString(body?.code) ? readString(body?.error) : null;

    const fieldFromCode = FIELD_BY_CODE[code];
    if (fieldFromCode) {
      showFieldErrors({ [fieldFromCode]: serverMessage ?? DEFAULT_FIELD_MESSAGES[fieldFromCode] });
      return;
    }

    if (code === "too_long" || code === "missing_fields") {
      // Le serveur ne nomme pas toujours le champ : on le retrouve côté client.
      const clientErrors = validateClient(formData);
      const target = isFieldName(body?.field)
        ? body.field
        : FIELD_ORDER.find(field => clientErrors[field]);
      if (target) {
        showFieldErrors({ [target]: serverMessage ?? clientErrors[target] ?? DEFAULT_FIELD_MESSAGES[target] });
        return;
      }
      toast({
        title: "Formulaire incomplet",
        description: serverMessage ?? "Vérifiez les champs obligatoires puis réessayez.",
        variant: "destructive",
      });
      return;
    }

    switch (code) {
      case "rate_limited":
        toast({
          title: "Trop de tentatives",
          description: `Trop de tentatives. Réessayez dans une heure ou écrivez-nous à ${CONTACT_EMAIL}`,
          variant: "destructive",
        });
        return;
      case "upstream_error":
      case "not_configured":
        toast({
          title: "Envoi impossible",
          description: SEND_FAILED_MESSAGE,
          variant: "destructive",
        });
        return;
      case "payload_too_large":
        toast({
          title: "Envoi impossible",
          description: `${serverMessage ?? "Le service d'envoi est momentanément indisponible."} Écrivez-nous directement à ${CONTACT_EMAIL}.`,
          variant: "destructive",
        });
        return;
      default:
        toast({
          title: "Erreur",
          description: `${serverMessage ?? `Une erreur est survenue lors de l'envoi (code ${status}).`} Réessayez ou écrivez-nous à ${CONTACT_EMAIL}.`,
          variant: "destructive",
        });
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    const clientErrors = validateClient(formData);
    // Les erreurs s'affichent sous chaque champ, avec le focus sur la première
    if (showFieldErrors(clientErrors)) return;

    setIsSubmitting(true);
    setFieldErrors({});
    setStatusMessage("");

    // Timeout réseau : on abandonne la requête après 15 s
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      // Appel à la Vercel Function /api/send-quote :
      // - validation côté serveur
      // - envoi de l'email de notification + confirmation via Resend (clé serveur)
      const res = await fetch("/api/send-quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          name: formData.name.trim(),
          email: formData.email.trim(),
          phone: formData.phone.trim() || null,
          businessType: formData.businessType || null,
          services: formData.services,
          // Les options ne concernent que les sites : on ne les envoie pas si le
          // service correspondant a été décoché après coup.
          options: showOptions ? formData.options : [],
          projectDetails: formData.projectDetails || null,
          budget: formData.budget || null,
          timeline: formData.timeline || null,
          consentGiven: formData.consentGiven,
          website: formData.website,
        }),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as ApiErrorBody;
        handleApiError(res.status, body);
        return;
      }

      trackEvent("Devis - demande", {
        page: window.location.pathname,
        service: formData.services[0] ?? "non précisé",
      });
      dismiss(); // un message d'échec précédent ne doit pas rester à côté de la confirmation
      setSent({ email: formData.email.trim(), services: selectedServiceLabels });

      // Reset form
      setFormData(emptyForm);
      setShowMore(false);
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === "AbortError";
      toast({
        title: isTimeout ? "Délai dépassé" : "Connexion impossible",
        description: isTimeout
          ? `Le serveur n'a pas répondu en ${REQUEST_TIMEOUT_MS / 1000} secondes. Si vous ne recevez pas d'email de confirmation, appelez-nous au ${CONTACT_PHONE} ou écrivez à ${CONTACT_EMAIL}.`
          : `Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez, ou appelez-nous au ${CONTACT_PHONE}, ou écrivez à ${CONTACT_EMAIL}.`,
        variant: "destructive",
      });
    } finally {
      window.clearTimeout(timeoutId);
      setIsSubmitting(false);
    }
  };

  return (
    <section id="devis" className="py-12 relative">
      {/* Background Ambience */}
      <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-blue-600/10 rounded-full blur-[40px] md:blur-[100px] pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-[500px] h-[500px] bg-purple-600/10 rounded-full blur-[40px] md:blur-[100px] pointer-events-none" />

      <div className="container mx-auto px-4 relative z-10">
        <div className="text-center mb-16">
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-4xl md:text-5xl font-bold mb-4 pb-3 leading-relaxed bg-gradient-to-r from-blue-400 via-purple-300 to-blue-400 bg-clip-text text-transparent drop-shadow-[0_0_20px_rgba(100,150,255,0.6)]"
          >
            Demande de Devis
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.1 }}
            className="text-lg text-blue-100/80 max-w-2xl mx-auto"
          >
            Parlez-nous de votre projet, nous construisons l'avenir ensemble
          </motion.p>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true }}
        >
          <Card className="max-w-4xl mx-auto bg-slate-900/40 backdrop-blur-xl border border-white/10 shadow-[0_0_50px_rgba(59,130,246,0.15)] relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-blue-500 to-transparent opacity-50" />

            {sent ? (
              <CardContent className="px-6 pt-6 md:px-10">
                <FormConfirmation
                  title="Votre demande est bien partie"
                  recap={[
                    { label: "Nous vous répondrons à", value: sent.email },
                    ...(sent.services ? [{ label: "Service", value: sent.services }] : []),
                  ]}
                  resetLabel="Faire une autre demande"
                  onReset={() => setSent(null)}
                >
                  <p>
                    Nous lisons votre message et revenons vers vous sous <strong className="text-white">48 h ouvrées</strong>.
                  </p>
                  <p className="text-sm">
                    Un email récapitulatif vient de vous être envoyé. S'il n'arrive pas, regardez dans vos spams ou
                    écrivez-nous à {CONTACT_EMAIL}.
                  </p>
                </FormConfirmation>
              </CardContent>
            ) : (
            <>
            <CardHeader className="text-center pb-8 border-b border-white/5">
              <CardTitle className="text-2xl text-white">Démarrons votre projet</CardTitle>
              <CardDescription className="text-blue-200/80">
                4 champs, 1 minute. Devis gratuit et sans engagement, réponse sous 48 h ouvrées.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-8 px-6 md:px-10">
              <form onSubmit={handleSubmit} noValidate className="space-y-6">
                {/* Zone d'annonce pour les lecteurs d'écran (toujours présente dans le DOM) */}
                <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
                  {statusMessage}
                </p>

                {/* Honeypot anti-spam : hors écran, hors tabulation, ignoré par les lecteurs d'écran */}
                <div aria-hidden="true" className="absolute -left-[9999px] top-0 h-px w-px overflow-hidden">
                  <label htmlFor="quote-website">Site web (ne pas remplir)</label>
                  <input
                    id="quote-website"
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={formData.website}
                    onChange={(e) => updateField("website", e.target.value)}
                  />
                </div>

                {/* Les 4 champs : nom, email, téléphone, projet */}
                <div className="space-y-6">
                  <div className="grid md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <Label htmlFor="quote-name" className="text-blue-200">Nom complet *</Label>
                      <Input
                        id="quote-name"
                        ref={nameRef}
                        name="name"
                        autoComplete="name"
                        value={formData.name}
                        onChange={(e) => updateField("name", e.target.value)}
                        placeholder="Jean Dupont"
                        required
                        maxLength={NAME_MAX}
                        aria-invalid={fieldErrors.name ? true : undefined}
                        aria-describedby={describedBy(fieldErrors.name && "quote-name-error")}
                        className={cn(inputClass, fieldErrors.name && inputErrorClass)}
                      />
                      <FieldError id="quote-name-error" message={fieldErrors.name} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="quote-email" className="text-blue-200">Email *</Label>
                      <Input
                        id="quote-email"
                        ref={emailRef}
                        name="email"
                        type="email"
                        autoComplete="email"
                        inputMode="email"
                        value={formData.email}
                        onChange={(e) => updateField("email", e.target.value)}
                        placeholder="jean@exemple.fr"
                        required
                        maxLength={EMAIL_MAX}
                        aria-invalid={fieldErrors.email ? true : undefined}
                        aria-describedby={describedBy(fieldErrors.email && "quote-email-error")}
                        className={cn(inputClass, fieldErrors.email && inputErrorClass)}
                      />
                      <FieldError id="quote-email-error" message={fieldErrors.email} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="quote-phone" className="text-blue-200">
                        Téléphone <span className="font-normal text-blue-200/70">(facultatif)</span>
                      </Label>
                      <Input
                        id="quote-phone"
                        ref={phoneRef}
                        name="phone"
                        type="tel"
                        autoComplete="tel"
                        inputMode="tel"
                        value={formData.phone}
                        onChange={(e) => updateField("phone", e.target.value)}
                        placeholder="06 12 34 56 78"
                        pattern={PHONE_PATTERN}
                        maxLength={PHONE_MAX}
                        title={PHONE_HINT}
                        aria-invalid={fieldErrors.phone ? true : undefined}
                        aria-describedby={describedBy(fieldErrors.phone && "quote-phone-error")}
                        className={cn(inputClass, fieldErrors.phone && inputErrorClass)}
                      />
                      <FieldError id="quote-phone-error" message={fieldErrors.phone} />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="quote-projectDetails" className="text-blue-200">
                      Votre projet en une phrase {formData.services.length === 0 ? "*" : <span className="font-normal text-blue-200/70">(facultatif)</span>}
                    </Label>
                    <Textarea
                      id="quote-projectDetails"
                      ref={detailsRef}
                      name="projectDetails"
                      value={formData.projectDetails}
                      onChange={(e) => updateField("projectDetails", e.target.value)}
                      placeholder="Ex. : un site pour mon restaurant, avec la carte et la réservation en ligne"
                      rows={3}
                      required={formData.services.length === 0}
                      maxLength={DETAILS_MAX}
                      aria-invalid={fieldErrors.projectDetails ? true : undefined}
                      aria-describedby={describedBy(fieldErrors.projectDetails && "quote-projectDetails-error")}
                      className={cn(
                        "bg-slate-800/50 border-white/10 text-white placeholder:text-blue-200/50 focus:border-blue-400/50 focus:bg-slate-800/80 transition-all resize-none",
                        fieldErrors.projectDetails && inputErrorClass,
                      )}
                    />
                    <FieldError id="quote-projectDetails-error" message={fieldErrors.projectDetails} />
                  </div>
                </div>

                {/* Précisions facultatives : utiles pour chiffrer, jamais bloquantes */}
                <div className="rounded-xl border border-white/10 bg-slate-800/20">
                  <button
                    type="button"
                    aria-expanded={showMore}
                    aria-controls="quote-more"
                    onClick={() => setShowMore(open => !open)}
                    className="flex w-full items-center justify-between gap-4 rounded-xl px-5 py-4 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                  >
                    <span>
                      <span className="block font-medium text-white">Préciser mon projet (facultatif)</span>
                      <span className="block text-sm text-blue-200/80">
                        {selectedServiceLabels ? `Service choisi : ${selectedServiceLabels}` : "Service, options, budget, délai"}
                      </span>
                    </span>
                    <ChevronDown
                      className={cn("h-5 w-5 shrink-0 text-blue-300 transition-transform", showMore && "rotate-180")}
                      aria-hidden="true"
                    />
                  </button>
                  <div id="quote-more" hidden={!showMore} className="space-y-8 px-5 pb-6 pt-2">
                {/* Services (groupe de boutons à bascule) */}
                <fieldset
                  ref={servicesRef}
                  className="min-w-0"
                  aria-describedby={describedBy(fieldErrors.services && "quote-services-error")}
                >
                  <legend className="text-base font-semibold text-white">Services souhaités</legend>
                  <div className="mt-4 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                    {serviceTypes.map((service) => {
                      const Icon = service.icon;
                      const isSelected = formData.services.includes(service.id);
                      return (
                        <motion.button
                          key={service.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => handleServiceToggle(service.id)}
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          className={cn(
                            "cursor-pointer relative w-full p-4 rounded-xl border transition-all duration-300 flex flex-col items-center text-center gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0F1E]",
                            isSelected
                              ? "bg-blue-600/20 border-blue-400 shadow-[0_0_15px_rgba(59,130,246,0.3)]"
                              : "bg-slate-800/30 border-white/5 hover:bg-slate-800/60 hover:border-white/20",
                          )}
                        >
                          <span className={cn("p-2 rounded-lg", isSelected ? "bg-blue-500 text-white" : "bg-slate-700/50 text-slate-400")}>
                            <Icon className="w-5 h-5" aria-hidden="true" />
                          </span>
                          <span className="space-y-1">
                            <span className={cn("block text-sm font-semibold", isSelected ? "text-white" : "text-blue-100/70")}>
                              {service.label}
                            </span>
                            <span className="block text-xs text-blue-200/40">{service.description}</span>
                          </span>
                          {isSelected && (
                            <span className="absolute top-2 right-2 text-blue-400" aria-hidden="true">
                              <Check className="w-4 h-4" />
                            </span>
                          )}
                        </motion.button>
                      );
                    })}
                  </div>
                  <div className="mt-3">
                    <FieldError id="quote-services-error" message={fieldErrors.services} />
                  </div>
                </fieldset>

                {showOptions && (
                  <fieldset className="min-w-0">
                    <legend className="text-base font-semibold text-white">
                      Options pour votre site <span className="font-normal text-blue-200/60">(facultatif, prix HT)</span>
                    </legend>
                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      {quoteOptions.map((option) => {
                        const isSelected = formData.options.includes(option.id);
                        return (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => handleOptionToggle(option.id)}
                            className={cn(
                              "flex w-full items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400",
                              isSelected
                                ? "border-blue-400 bg-blue-600/20 text-white"
                                : "border-white/5 bg-slate-800/30 text-blue-100/70 hover:border-white/20",
                            )}
                          >
                            <span className="flex items-center gap-2">
                              <span
                                className={cn(
                                  "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                                  isSelected ? "border-blue-400 bg-blue-500" : "border-white/30",
                                )}
                                aria-hidden="true"
                              >
                                {isSelected && <Check className="h-3 w-3 text-white" />}
                              </span>
                              {option.label}
                            </span>
                            <span className="shrink-0 whitespace-nowrap text-xs text-cyan-300">{option.price}</span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                )}

                  <div className="grid md:grid-cols-3 gap-6">
                    <div className="space-y-2">
                      <Label htmlFor="quote-businessType" className="text-blue-200">Type d'activité</Label>
                      <Select
                        value={formData.businessType}
                        onValueChange={(value) => updateField("businessType", value)}
                      >
                        <SelectTrigger id="quote-businessType" className="bg-slate-800/50 border-white/10 text-white h-11 focus:ring-blue-500/30">
                          <SelectValue placeholder="Sélectionnez votre secteur" />
                        </SelectTrigger>
                        <SelectContent>
                          {businessTypes.map((type) => (
                            <SelectItem key={type} value={type}>
                              {type}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="quote-budget" className="text-blue-200">Budget estimé</Label>
                      <Select
                        value={formData.budget}
                        onValueChange={(value) => updateField("budget", value)}
                      >
                        <SelectTrigger id="quote-budget" className="bg-slate-800/50 border-white/10 text-white h-11">
                          <SelectValue placeholder="Votre budget" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="<500">Moins de 500€</SelectItem>
                          <SelectItem value="500-1000">500€ - 1 000€</SelectItem>
                          <SelectItem value="1000-2500">1 000€ - 2 500€</SelectItem>
                          <SelectItem value="2500-5000">2 500€ - 5 000€</SelectItem>
                          <SelectItem value="5000-10000">5 000€ - 10 000€</SelectItem>
                          <SelectItem value=">10000">Plus de 10 000€</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="quote-timeline" className="text-blue-200">Délai souhaité</Label>
                      <Select
                        value={formData.timeline}
                        onValueChange={(value) => updateField("timeline", value)}
                      >
                        <SelectTrigger id="quote-timeline" className="bg-slate-800/50 border-white/10 text-white h-11">
                          <SelectValue placeholder="Votre échéance" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="urgent">Urgent (moins de 2 semaines)</SelectItem>
                          <SelectItem value="1month">Dans le mois</SelectItem>
                          <SelectItem value="2-3months">2-3 mois</SelectItem>
                          <SelectItem value="flexible">Flexible</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  </div>
                </div>

                {/* Consent */}
                <div className="space-y-2">
                <div className="flex items-start space-x-3 p-4 bg-blue-900/10 border border-blue-500/10 rounded-lg">
                  <Checkbox
                    id="quote-consent"
                    ref={consentRef}
                    name="consentGiven"
                    checked={formData.consentGiven}
                    aria-required="true"
                    aria-invalid={fieldErrors.consentGiven ? true : undefined}
                    aria-describedby={describedBy(fieldErrors.consentGiven && "quote-consent-error")}
                    onCheckedChange={(checked) => updateField("consentGiven", checked === true)}
                    className="mt-1 border-blue-400/50 data-[state=checked]:bg-blue-500"
                  />
                  <label
                    htmlFor="quote-consent"
                    className="text-sm text-blue-200/80 leading-relaxed cursor-pointer select-none"
                  >
                    J'ai pris connaissance de la{" "}
                    <Link
                      to="/confidentialite"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-400 hover:text-blue-300 underline"
                    >
                      politique de confidentialité
                    </Link>
                    <span> et j'accepte que mes données soient utilisées pour répondre à cette demande.</span>
                  </label>
                </div>
                <FieldError id="quote-consent-error" message={fieldErrors.consentGiven} />
                </div>

                <Button
                  type="submit"
                  disabled={isSubmitting}
                  aria-busy={isSubmitting}
                  className="w-full bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-bold h-14 text-lg shadow-[0_0_30px_rgba(79,70,229,0.4)] hover:shadow-[0_0_40px_rgba(79,70,229,0.6)] rounded-xl transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed group relative overflow-hidden"
                >
                  <span className="relative z-10 flex items-center gap-2">
                    {isSubmitting ? "Envoi en cours..." : "Demander mon devis gratuit"}
                    {!isSubmitting && <Send className="w-5 h-5 group-hover:translate-x-1 transition-transform" aria-hidden="true" />}
                  </span>
                  <div className="absolute inset-0 bg-gradient-to-r from-blue-400/20 to-purple-400/20 opacity-0 group-hover:opacity-100 transition-opacity" />
                </Button>
              </form>
            </CardContent>
            </>
            )}
          </Card>
        </motion.div>
      </div>
    </section>
  );
};

export default QuoteForm;
