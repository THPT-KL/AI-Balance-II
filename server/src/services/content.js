// Nạp các file nội dung (JSON) bằng "import" tĩnh để cả Node lẫn Supabase Edge Functions (Deno) đều đóng gói được.
import map from '../data/map-areas.json' with { type: 'json' };
import checkin from '../data/checkin.json' with { type: 'json' };
import scenarios from '../data/scenarios.json' with { type: 'json' };
import decision from '../data/decision.json' with { type: 'json' };
import missions from '../data/missions.json' with { type: 'json' };
import safety from '../data/safety.json' with { type: 'json' };
import points from '../data/points.json' with { type: 'json' };
import selfcare from '../data/selfcare.json' with { type: 'json' };
import tips from '../data/tips.json' with { type: 'json' };

export function loadContent() {
  return { map, checkin, scenarios, decision, missions, safety, points, selfcare, tips };
}
