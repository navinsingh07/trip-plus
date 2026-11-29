import { AlertTriangle } from "lucide-react";

interface MissingLegNudgeProps {
  missingReturnLeg: boolean;
  missingStay: boolean;
  destinationCity: string;
}

export function MissingLegNudge({
  missingReturnLeg,
  missingStay,
  destinationCity,
}: MissingLegNudgeProps) {
  if (!missingReturnLeg && !missingStay) return null;

  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {missingReturnLeg && (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
          No return leg found from {destinationCity}
        </div>
      )}
      {missingStay && (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
          Multi-day trip with no hotel stay detected
        </div>
      )}
    </div>
  );
}
