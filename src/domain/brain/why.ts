import { muscleName } from '../analytics/weekly';
import type { Change, Text } from './engine';

export interface Why {
  /** What the Brain saw in the person's logs: the engine's own reason, with their numbers. */
  saw: Text;
  /** What this change does to next week. */
  does: Text;
  /** What the person can do about it, plain steps. */
  steps: Text[];
}

const num = (n: number) => Math.round(n).toLocaleString('en-IN');

/** What the change itself does, from its own numbers. */
function does(c: Change): Text {
  switch (c.kind) {
    case 'calories': {
      const d = c.to - c.from;
      return d > 0
        ? {
            en: `Your daily calorie target goes up by ${num(d)} kcal, from ${num(c.from)} to ${num(c.to)}.`,
            hi: `Aapka daily calorie target ${num(d)} kcal badhega, ${num(c.from)} se ${num(c.to)}.`,
          }
        : {
            en: `Your daily calorie target goes down by ${num(-d)} kcal, from ${num(c.from)} to ${num(c.to)}.`,
            hi: `Aapka daily calorie target ${num(-d)} kcal ghatega, ${num(c.from)} se ${num(c.to)}.`,
          };
    }
    case 'protein':
      return {
        en: `Your protein target moves from ${num(c.from)} g to ${num(c.to)} g a day.`,
        hi: `Aapka protein target ${num(c.from)} g se ${num(c.to)} g roz hoga.`,
      };
    case 'sets': {
      const m = muscleName(c.muscle);
      return c.to > c.from
        ? {
            en: `${m} gets ${num(c.to - c.from)} more hard sets next week (${num(c.from)} to ${num(c.to)}).`,
            hi: `${m} ko agle hafte ${num(c.to - c.from)} hard sets zyada milenge (${num(c.from)} se ${num(c.to)}).`,
          }
        : {
            en: `${m} gets ${num(c.from - c.to)} fewer hard sets next week (${num(c.from)} to ${num(c.to)}).`,
            hi: `${m} ko agle hafte ${num(c.from - c.to)} hard sets kam milenge (${num(c.from)} se ${num(c.to)}).`,
          };
    }
    case 'deload':
      return {
        en: `A lighter week: about ${Math.round(c.share * 100)}% fewer sets, same exercises, then back to normal.`,
        hi: `Ek halka hafta: lagbhag ${Math.round(c.share * 100)}% kam sets, wahi exercises, phir normal.`,
      };
    case 'swap':
      return {
        en: 'One exercise is swapped for a close alternative that works the same muscles.',
        hi: 'Ek exercise ko milte-julte alternative se badla jayega jo wahi muscles chalata hai.',
      };
    case 'session':
      return {
        en: `Sessions are planned to about ${num(c.minutes)} minutes next week.`,
        hi: `Agle hafte sessions lagbhag ${num(c.minutes)} minute ke honge.`,
      };
    case 'restore':
      return {
        en: 'A temporary change has run its course, so your usual plan comes back.',
        hi: 'Ek temporary change khatam ho gaya, isliye aapka normal plan wapas aayega.',
      };
  }
}

/** What the person can do, by what caused the change. Plain, safe steps; never a new number. */
function steps(c: Change): Text[] {
  switch (c.cause) {
    case 'pace':
      return [
        {
          en: 'Log every meal for the next week, including drinks and cooking oil. Missed food is the most common reason the pace is off.',
          hi: 'Agle hafte har meal log kijiye, drinks aur cooking oil bhi. Chhoota hua khana pace bigadne ki sabse aam wajah hai.',
        },
        {
          en: 'Weigh in 3 or 4 mornings a week, after the toilet and before eating. The plan reads the 7-day average, not one day.',
          hi: 'Hafte mein 3 ya 4 subah weigh-in kijiye, toilet ke baad aur khane se pehle. Plan 7 din ka average padhta hai, ek din nahi.',
        },
      ];
    case 'floor':
      return [
        {
          en: 'Eating below this level costs muscle and energy more than it speeds fat loss. Stay at the new target.',
          hi: 'Is level se kam khane se fat loss tez nahi hota, muscle aur energy jaati hai. Naye target par rahiye.',
        },
        {
          en: 'If you want faster progress, add steps or a session rather than cutting more food.',
          hi: 'Tez progress chahiye to khana aur kam karne ke bajay steps ya ek session badhaiye.',
        },
      ];
    case 'protein':
      return [
        {
          en: 'Split protein over 3 to 4 meals, about a palm-sized serving each time.',
          hi: 'Protein ko 3 se 4 meals mein baantiye, har baar lagbhag ek hatheli jitna.',
        },
        {
          en: 'Easy adds: curd or paneer, eggs, dal with soya, or a scoop of whey.',
          hi: 'Aasaan options: dahi ya paneer, ande, dal ke saath soya, ya ek scoop whey.',
        },
      ];
    case 'progress':
    case 'personal':
      return [
        {
          en: 'Keep your sets hard: finish most within 1 to 3 reps of failure, and log the RIR.',
          hi: 'Sets ko hard rakhiye: zyada sets failure se 1 se 3 reps pehle khatam kijiye, aur RIR log kijiye.',
        },
        {
          en: 'Keep logging every workout. The plan checks again next week with the new numbers.',
          hi: 'Har workout log karte rahiye. Plan agle hafte naye numbers ke saath phir check karega.',
        },
      ];
    case 'recovery':
    case 'deload':
      return [
        {
          en: 'Sleep and food matter most this week: aim for 7 to 9 hours and eat at least your target.',
          hi: 'Is hafte neend aur khana sabse zaroori hai: 7 se 9 ghante sone ki koshish kijiye aur kam se kam target khaiye.',
        },
        {
          en: 'Keep the weights you use, just do fewer sets. Strength usually comes back stronger after.',
          hi: 'Wahi weights rakhiye, bas sets kam kijiye. Iske baad strength aksar aur behtar aati hai.',
        },
      ];
    case 'stall':
      return [
        {
          en: 'Try the swapped exercise for 3 to 4 weeks before judging it. A new movement often restarts progress.',
          hi: 'Naye exercise ko judge karne se pehle 3 se 4 hafte try kijiye. Nayi movement se progress aksar phir shuru hoti hai.',
        },
        {
          en: 'Add a rep or a little weight when every set reaches the top of the rep range.',
          hi: 'Jab har set rep range ke top tak pahunche, ek rep ya thoda weight badhaiye.',
        },
      ];
    case 'pain':
      return [
        {
          en: 'Train pain-free: stop any movement that hurts, and use the swap or a lighter load.',
          hi: 'Bina dard ke train kijiye: jo movement dard de use rokiye, swap ya halka weight lijiye.',
        },
        {
          en: 'If the pain is sharp, swollen or lasts more than a week, see a doctor or physiotherapist.',
          hi: 'Agar dard tez hai, sujan hai ya ek hafte se zyada hai, doctor ya physiotherapist ko dikhaiye.',
        },
      ];
    case 'event':
      return [
        {
          en: 'Do what you can this week. Nothing is lost: the plan goes back to normal by itself afterwards.',
          hi: 'Is hafte jitna ho sake kijiye. Kuch nahi bigadta: baad mein plan apne aap normal ho jayega.',
        },
      ];
    case 'health':
      if (c.kind === 'deload')
        return [
          {
            en: 'Train when you feel up to it. Keep your weights, do fewer sets, and stop early if you need to.',
            hi: 'Jab mann ho tab train kijiye. Wahi weights rakhiye, sets kam kijiye, aur zarurat ho to jaldi ruk jaiye.',
          },
          {
            en: 'If symptoms are severe or keep coming back, a gynaecologist can help.',
            hi: 'Agar symptoms bahut zyada hain ya baar baar aate hain, gynaecologist madad kar sakte hain.',
          },
        ];
      return [
        {
          en: 'Eat at about your maintenance. Your doctor can tell you what is right for you now.',
          hi: 'Lagbhag apne maintenance par khaiye. Abhi aapke liye kya sahi hai, aapke doctor bata sakte hain.',
        },
      ];
    case 'restore':
      return [
        {
          en: 'Nothing to do: just follow your usual plan again.',
          hi: 'Kuch karne ki zaroorat nahi: bas apna normal plan phir follow kijiye.',
        },
      ];
  }
}

/**
 * Why a change is proposed, for the person it is proposed to: what the Brain saw in their own
 * logs (the engine's reason, unchanged), what the change does (its own numbers), and what they
 * can do. It adds no new estimate; the science page stays one tap further for the evidence.
 */
export function explainChange(c: Change): Why {
  return { saw: c.reason, does: does(c), steps: steps(c) };
}
