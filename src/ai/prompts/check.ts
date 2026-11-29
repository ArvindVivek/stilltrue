// WP-06: check prompt (design 2.7).
import type { SourceRef } from '../../contracts';
import { CHECK_REASON_MAX_CHARS } from '../schemas';
import { CLAIM_TEXT_CHAR_CAP, DATA_RULE, capSources, capText, claimAlias, dataTag, sourceAlias, sourceBlock } from './shared';

export const CHECK_SYSTEM = [
  'For each claim, decide if the cited text directly supports it. "Supports" means a careful reader',
  'would agree the text says this, without outside knowledge. A claim that is broader than the text',
  '(e.g. "all servers" when the text says "the firewall") is not supported.',
  'Judge each claim only against the sources named in its cites attribute. A claim with no cited source is not supported.',
  `Return one result for every claim, using the claim's id exactly as written, with a short reason (under ${CHECK_REASON_MAX_CHARS} characters).`,
  // The spike's reasons said "S1 states ..."; people read these reasons and never see the aliases.
  'In the reason, refer to a source by its title, never by its id.',
  DATA_RULE,
].join('\n');

export function checkUser(claims: { id: string; text: string; citeIds: string[] }[], sources: SourceRef[]): string {
  const shown = capSources(sources);
  const aliasOf = new Map(shown.map((s, i) => [s.id, sourceAlias(i)]));
  const claimLines = claims.map((c, i) => {
    const cites = c.citeIds.map((id) => aliasOf.get(id)).filter((a): a is string => a !== undefined);
    return dataTag('claim', { id: claimAlias(i), cites: [...new Set(cites)].join(' ') }, capText(c.text, CLAIM_TEXT_CHAR_CAP));
  });
  return [...claimLines, ...shown.map(sourceBlock)].join('\n');
}
