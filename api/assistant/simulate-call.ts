import type { VercelRequest, VercelResponse } from '../types';

async function requireUser(req: VercelRequest) {
  const raw = req.headers?.authorization || req.headers?.Authorization || '';
  const header = Array.isArray(raw) ? raw[0] : String(raw || '');
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  const url = (process.env.SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/(rest|auth)\/v1$/i, '');
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey || !token) return null;
  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: anonKey },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string };
    return data.id ? data : null;
  } catch {
    return null;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (!(await requireUser(req))) {
    res.status(401).json({ error: 'Wymagane logowanie' });
    return;
  }

  const { scenarioType = 'default' } = req.body || {};

  const defaultCall = {
    caller: 'Piotr Kowalski',
    phone: '+48 601 234 567',
    subject: 'Strona internetowa',
    summary:
      'Piotr potrzebuje zmian na stronie internetowej do piątku i prosi o kontakt jutro rano.',
    actionTask: 'Oddzwonić do Piotra jutro rano w sprawie strony internetowej',
    transcript: [
      { speaker: 'caller', text: 'Dzień dobry, chciałem porozmawiać z Marcinem.' },
      {
        speaker: 'assistant',
        text: 'Dzień dobry. Marcin jest obecnie niedostępny. Mogę przekazać mu wiadomość. W czym mogę pomóc?',
      },
      {
        speaker: 'caller',
        text: 'Chodzi o stronę internetową. Proszę powiedzieć, że potrzebuję zmian do piątku i żeby oddzwonił jutro rano.',
      },
      {
        speaker: 'assistant',
        text: 'Oczywiście, zapisałem wiadomość: zmiany na stronie do piątku i prośba o kontakt jutro rano. Przekażę Marcinowi od razu po powrocie. Miłego dnia!',
      },
    ],
  };

  if (scenarioType === 'mechanic') {
    res.status(200).json({
      caller: 'Tomasz (Mechanik)',
      phone: '+48 502 987 654',
      subject: 'Odbiór samochodu z serwisu',
      summary:
        'Samochód jest gotowy do odbioru. Wymieniono klocki hamulcowe i olej. Warsztat czynny do 18:00.',
      actionTask: 'Odebrać samochód od mechanika Tomasza przed 18:00',
      transcript: [
        { speaker: 'caller', text: 'Cześć Marcin, z tej strony Tomek z warsztatu samochodowego.' },
        {
          speaker: 'assistant',
          text: 'Dzień dobry! Marcin jest teraz zajęty, jestem jego asystentem. Słucham?',
        },
        {
          speaker: 'caller',
          text: 'Auto jest już zrobione, klocki i olej wymienione, można odbierać dzisiaj do godziny 18:00.',
        },
        {
          speaker: 'assistant',
          text: 'Świetnie, zapisałem informację o odbiorze auta do 18:00. Marcin otrzyma notatkę.',
        },
      ],
    });
    return;
  }

  if (scenarioType === 'doctor') {
    res.status(200).json({
      caller: 'Przychodnia Medyczna',
      phone: '+48 22 800 11 22',
      subject: 'Potwierdzenie wizyty',
      summary:
        'Pani z rejestracji prosi o potwierdzenie wizyty u stomatologa w czwartek o 15:30.',
      actionTask: 'Potwierdzić wizytę u stomatologa na czwartek 15:30',
      transcript: [
        {
          speaker: 'caller',
          text: 'Dzień dobry, dzwonię z Centrum Medycznego w sprawie czwartkowej wizyty.',
        },
        {
          speaker: 'assistant',
          text: 'Dzień dobry, asystent Marcina przy telefonie. Marcin jest w tej chwili na spotkaniu.',
        },
        {
          speaker: 'caller',
          text: 'Chciałam tylko potwierdzić wizytę u stomatologa w czwartek na 15:30.',
        },
        {
          speaker: 'assistant',
          text: 'Dziękuję, zapisałem termin czwartek 15:30 i przekażę do kalendarza Marcina.',
        },
      ],
    });
    return;
  }

  res.status(200).json(defaultCall);
}
