// WP-04: Jira ticket reads through `platform().jira` (as the app).
// POST /rest/api/3/search/jql with fields summary,status,resolution,resolutiondate,comment.
import type { Ticket } from '../contracts';
import { notImplemented } from '../stub';

/** One JQL page (`project = {key}`, all statuses so reopens are seen). `next` is the nextPageToken. */
export async function searchTickets(projectKey: string, nextPageToken: string | null): Promise<{ tickets: Ticket[]; next: string | null }> { notImplemented('WP-04', projectKey, nextPageToken); }

/** Maps one search/jql issue to a Ticket: text = summary + resolution + last comment, capped at TICKET_TEXT_CAP. */
export function toTicket(issue: unknown): Ticket { notImplemented('WP-04', issue); }

/** Current statuses of the given tickets in one JQL call (the sweep). */
export async function getTicketStatuses(issueKeys: string[]): Promise<Ticket[]> { notImplemented('WP-04', issueKeys); }
