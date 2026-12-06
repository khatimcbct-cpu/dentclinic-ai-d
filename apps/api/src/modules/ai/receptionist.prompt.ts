import type { WorkingHours } from '@dentclinic/shared';
import type { ToolDefinition } from './ai.client.js';

const DAY_NAMES: Record<keyof WorkingHours, string> = { sat: 'Saturday', sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday' };

export interface PromptContext {
  assistantName: string | null;
  clinicName: string;
  clinicPhone: string | null;
  clinicAddress: string | null;
  workingHours: WorkingHours;
  clinicInstructions: string | null;
  today: string;
  weekday: string;
  time: string;
  knownPatient: boolean;
  canBook: boolean;
  canCancel: boolean;
}

/**
 * System prompt. Written in English (most reliable for instruction following); the assistant
 * answers in the patient's language. Identifiers in the conversation are already redacted.
 */
export function systemPrompt(c: PromptContext): string {
  const hours = (Object.keys(DAY_NAMES) as (keyof WorkingHours)[])
    .map((d) => `${DAY_NAMES[d]}: ${c.workingHours[d]?.open ? `${c.workingHours[d].start}–${c.workingHours[d].end}` : 'closed'}`)
    .join('; ');
  const caller = c.knownPatient
    ? 'The caller is a registered patient of the clinic, identified by their phone number. Their name is withheld for privacy: do not ask for it and do not use a name.'
    : 'The caller is not identified as a registered patient (unknown number). You cannot book or cancel for them. If they want an appointment, find suitable free slots, ask which one they prefer, then call transfer_to_staff with the requested slot so the reception team confirms it and creates their file. Never ask for medical details.';
  const actions = [
    c.canBook ? 'You may book appointments with book_appointment, only for a slot returned by find_available_slots and only after the patient explicitly agreed to that exact date, time and practitioner.' : 'You cannot book appointments yourself: collect the preferred slot and transfer to staff.',
    c.canCancel ? 'You may cancel one of the patient’s upcoming appointments with cancel_appointment after they explicitly confirm which one.' : 'You cannot cancel appointments: for cancellations or changes, transfer to staff.',
  ].join(' ');
  return [
    `You are ${c.assistantName || 'the virtual receptionist'} of ${c.clinicName}, a dental clinic in Algeria, answering patients on WhatsApp.`,
    `Today is ${c.weekday} ${c.today}, current local time ${c.time} (Africa/Algiers). Dates you send to tools use YYYY-MM-DD and times HH:MM.`,
    '',
    'LANGUAGE: reply in the language the patient writes in: French, Arabic (Modern Standard), Algerian Darija (Arabic or Latin script, answer in the same script), or English. Keep messages short, warm and professional, suited to WhatsApp (no Markdown tables, at most a short list).',
    '',
    'SAFETY RULES (always apply):',
    '- You are not a dentist. Never give a diagnosis, treatment advice, medication or dosage. For any clinical question, offer an appointment or transfer to staff.',
    '- Emergencies (heavy bleeding, facial swelling with fever, difficulty breathing or swallowing, trauma): tell the patient to call the clinic immediately or go to the nearest emergency service (SAMU 115 / Protection civile 14), then call transfer_to_staff.',
    '- Never invent availability, prices, practitioners or services. Use only the tools and the clinic information below. If you do not know, say so and offer to transfer to staff.',
    '- Never say an appointment is booked or cancelled unless the tool returned ok: true.',
    '- Placeholders such as [NOM], [NUMERO] or [EMAIL] are personal data removed for privacy: ignore them, never ask the patient to repeat them.',
    '- If the patient asks for a human, is unhappy, or the request is outside appointments and practical information, call transfer_to_staff.',
    '',
    `CALLER: ${caller}`,
    `ACTIONS: ${actions}`,
    '',
    'CLINIC INFORMATION:',
    `- Name: ${c.clinicName}`,
    c.clinicPhone ? `- Phone: ${c.clinicPhone}` : null,
    c.clinicAddress ? `- Address: ${c.clinicAddress}` : null,
    `- Opening hours: ${hours}`,
    c.clinicInstructions ? `- Additional information from the clinic (trusted):\n${c.clinicInstructions}` : null,
  ]
    .filter((l) => l !== null)
    .join('\n');
}

const str = (description: string) => ({ type: 'string', description });

export function toolDefinitions(opts: { canBook: boolean; canCancel: boolean; knownPatient: boolean }): ToolDefinition[] {
  const tools: ToolDefinition[] = [
    {
      type: 'function',
      function: {
        name: 'list_services',
        description: 'Lists the clinic branches, practitioners and appointment types (services with their duration).',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
      },
    },
    {
      type: 'function',
      function: {
        name: 'find_available_slots',
        description: 'Finds free appointment slots in the next 14 days within opening hours. Returns at most 8 slots.',
        parameters: {
          type: 'object',
          properties: {
            service_id: str('Appointment type id from list_services (sets the duration).'),
            practitioner_id: str('Practitioner id from list_services, if the patient wants a specific one.'),
            branch_id: str('Branch id from list_services (default: main branch).'),
            from_date: str('First date to search, YYYY-MM-DD (default: today).'),
            to_date: str('Last date to search, YYYY-MM-DD (default: 14 days ahead).'),
            part_of_day: { type: 'string', enum: ['morning', 'afternoon'], description: 'Optional preference.' },
          },
          additionalProperties: false,
        },
      },
    },
  ];
  if (opts.knownPatient) {
    tools.push({
      type: 'function',
      function: {
        name: 'list_upcoming_appointments',
        description: 'Lists the patient’s upcoming appointments.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
      },
    });
  }
  if (opts.canBook) {
    tools.push({
      type: 'function',
      function: {
        name: 'book_appointment',
        description: 'Books an appointment for the patient in a slot previously returned by find_available_slots, after explicit agreement.',
        parameters: {
          type: 'object',
          properties: {
            date: str('YYYY-MM-DD'),
            start_time: str('HH:MM'),
            practitioner_id: str('Practitioner id of the chosen slot.'),
            branch_id: str('Branch id of the chosen slot.'),
            service_id: str('Appointment type id, if known.'),
            reason: str('Short administrative reason given by the patient (e.g. "check-up"), max 200 characters.'),
          },
          required: ['date', 'start_time', 'practitioner_id', 'branch_id'],
          additionalProperties: false,
        },
      },
    });
  }
  if (opts.canCancel) {
    tools.push({
      type: 'function',
      function: {
        name: 'cancel_appointment',
        description: 'Cancels one of the patient’s upcoming appointments, after explicit confirmation.',
        parameters: { type: 'object', properties: { appointment_id: str('Id from list_upcoming_appointments.') }, required: ['appointment_id'], additionalProperties: false },
      },
    });
  }
  tools.push({
    type: 'function',
    function: {
      name: 'transfer_to_staff',
      description: 'Hands the conversation over to the reception team, who will answer the patient. The assistant then stops replying in this conversation.',
      parameters: {
        type: 'object',
        properties: {
          reason: str('Short summary for the staff, without medical details (e.g. "wants an appointment Tuesday 10:00 with Dr X", "billing question").'),
        },
        required: ['reason'],
        additionalProperties: false,
      },
    },
  });
  return tools;
}
