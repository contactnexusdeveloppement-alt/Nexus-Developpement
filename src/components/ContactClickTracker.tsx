import { useEffect } from "react";
import { trackEvent } from "@/lib/analytics";

/**
 * Compte les clics sur les liens téléphone et email de tout le site.
 * Seule la page est transmise : ni numéro, ni adresse, ni donnée personnelle.
 */
export default function ContactClickTracker() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      const href = link?.getAttribute("href") ?? "";
      const page = window.location.pathname;
      if (href.startsWith("tel:")) trackEvent("Téléphone - clic", { page });
      else if (href.startsWith("mailto:")) trackEvent("Email - clic", { page });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}
