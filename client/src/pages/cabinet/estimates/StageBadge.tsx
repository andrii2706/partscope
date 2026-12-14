import { Badge } from '../../../components/ui';
import { STAGE_VIEW } from '../../../lib/estimates';
import type { EstimateStage } from '../../../types';

export function StageBadge({ stage }: { stage: EstimateStage }) {
  const view = STAGE_VIEW[stage];
  return (
    <Badge tone={view.tone}>
      <span aria-hidden>{view.sign}</span> {view.label}
    </Badge>
  );
}
