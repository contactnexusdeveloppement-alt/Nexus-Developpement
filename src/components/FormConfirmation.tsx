import { useEffect, useRef } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface FormConfirmationProps {
  title: string;
  /** Rappel de ce qui a été demandé. */
  recap?: { label: string; value: string }[];
  children: React.ReactNode;
  resetLabel: string;
  onReset: () => void;
}

/**
 * Confirmation affichée à la place du formulaire, jusqu'à ce que le visiteur la
 * quitte : le toast disparaissait en quelques secondes et laissait un formulaire
 * vide, sans preuve que la demande était partie. Le titre reçoit le focus
 * (lecteurs d'écran) et ramène la page sur le message : le formulaire remplacé
 * est bien plus haut que lui.
 */
const FormConfirmation = ({ title, recap = [], children, resetLabel, onReset }: FormConfirmationProps) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
    // Défilement vertical seulement : scrollIntoView décale aussi la page de côté sur mobile.
    const box = boxRef.current?.getBoundingClientRect();
    if (box) {
      const top = window.scrollY + box.top - Math.max(100, (window.innerHeight - box.height) / 2);
      window.scrollTo({ top, behavior: "instant" });
    }
  }, []);

  return (
    <div ref={boxRef} className="mx-auto max-w-xl py-8 text-center">
      <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-400" aria-hidden="true" />
      <h3 ref={titleRef} tabIndex={-1} className="mt-5 text-2xl font-bold text-white outline-none">
        {title}
      </h3>
      {recap.length > 0 && (
        <dl className="mt-6 space-y-2 rounded-xl border border-white/10 bg-slate-800/40 p-5 text-left">
          {recap.map(({ label, value }) => (
            <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
              <dt className="text-blue-200/70">{label}</dt>
              <dd className="break-words font-medium text-white">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-6 space-y-3 leading-relaxed text-blue-100/80">{children}</div>
      <Button
        type="button"
        variant="ghost"
        onClick={onReset}
        className="mt-6 text-blue-300 hover:bg-white/5 hover:text-white"
      >
        {resetLabel}
      </Button>
    </div>
  );
};

export default FormConfirmation;
