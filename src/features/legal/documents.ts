import { TRIAL_DAYS } from '../../domain/entitlement/limits';
import { OWNER_NAME, SUPPORT_EMAIL } from './contact';

export interface LegalSection {
  heading: string;
  paragraphs?: string[];
  items?: string[];
}

export interface LegalDocument {
  slug: 'terms' | 'privacy' | 'refunds' | 'contact' | 'delete-account';
  title: string;
  /** Short name for footer links. */
  label: string;
  summary: string;
  sections: LegalSection[];
}

export const TERMS: LegalDocument = {
  slug: 'terms',
  title: 'Terms and conditions',
  label: 'Terms',
  summary: 'The rules for using Macrotrophy, in plain language.',
  sections: [
    {
      heading: 'About these terms',
      paragraphs: [
        `Macrotrophy is a workout logging app run by ${OWNER_NAME} in India ("we", "us"). By creating an account or using Macrotrophy you agree to these terms and to our Privacy policy and Cancellation and refund policy. If you do not agree, please do not use the app.`,
      ],
    },
    {
      heading: 'Using Macrotrophy',
      items: [
        'You need an account to use Macrotrophy, so your training is backed up and the same on every device. The welcome tour and these policies can be read without one.',
        'An account needs a real email address. You are responsible for keeping your password safe and for what happens under your account.',
        'If you are under 18, use Macrotrophy with the permission of a parent or guardian.',
        'Do not misuse the app: no attempts to break it, scrape it, resell it or get around its limits.',
      ],
    },
    // Added December 2026, for the app stores (Apple 1.2, Google user-generated content).
    {
      heading: 'Community and what you post',
      paragraphs: [
        'Community, groups and leaderboards are for members helping each other. There is zero tolerance for objectionable content or abusive users: no harassment, threats, hate, sexual or violent content, nudity, sharing other people’s photos or private details, dangerous advice, drug sourcing, scams or spam. You agree to these rules before your first post.',
        'You can report any post, reply, photo or member, and block any member, from the post or their name. We review reports within 24 hours. We remove content that breaks these rules and can mute or remove the account that posted it, including posts made anonymously. Photos from accounts in their first 7 days are checked before others see them.',
        'You keep ownership of what you post and let us show it in Macrotrophy. You can delete your posts at any time.',
      ],
    },
    {
      heading: 'Fitness information, not medical advice',
      paragraphs: [
        'Macrotrophy shows numbers and suggestions from what you log. They are for general fitness use and are not medical advice. Check with a doctor before starting a new training or diet plan, and stop if something hurts. You train at your own risk.',
      ],
    },
    {
      heading: 'Pro, trials and payments',
      items: [
        `New accounts get a ${TRIAL_DAYS} day free trial of Pro. It needs no payment details.`,
        'Pro is sold as a monthly, 3 month or yearly plan. The prices in Indian rupees are shown on the Pro page when you subscribe.',
        'Prices on the Pro page can be introductory prices. We may change prices for new subscriptions in the future.',
        'A subscription renews automatically at the end of each period until you cancel it.',
        'You can also pay once for a period of Pro. A one-time payment does not renew, and each one adds that period to the Pro time you have left.',
        'Payments are handled by Razorpay. We never see or store your card number or UPI PIN.',
        'Pro turns on as soon as your payment is confirmed.',
      ],
    },
    {
      heading: 'Buying Pro in the iPhone app',
      items: [
        'In the iPhone app, Pro is sold through the App Store and charged to your Apple ID. The price shown in the app is set in your App Store country and currency.',
        'It renews automatically at the same price unless you turn off auto-renew at least 24 hours before the end of the period. Apple charges your Apple ID within 24 hours before the period ends.',
        'Manage or cancel it in Settings on your iPhone: your name, then Subscriptions. Pro stays on until the end of the period you have paid for.',
        'Refunds for App Store purchases are decided by Apple. You can ask for one at reportaproblem.apple.com.',
        'Pro bought in the app also works on the website and on every device you sign in on.',
      ],
    },
    {
      heading: 'Cancelling and refunds',
      paragraphs: [
        'You can cancel any time from the Pro page. Pro stays on until the end of the period you have paid for. Our Cancellation and refund policy explains the details, including that payments are not refunded except where we made a mistake.',
      ],
    },
    {
      heading: 'Your data',
      paragraphs: [
        'What you log is yours. You can export it as CSV files from Settings and delete your account from the Account page. Our Privacy policy explains what we keep and why.',
      ],
    },
    {
      heading: 'Changes to the app and these terms',
      paragraphs: [
        'We may add, change or remove features, and we may update these terms. When we make an important change we will show a notice in the app. Using Macrotrophy after a change means you accept it.',
      ],
    },
    {
      heading: 'Our responsibility',
      paragraphs: [
        'We work to keep Macrotrophy running and accurate, but it is provided as it is, without a promise that it will always be available or free of errors. To the extent the law allows, we are not responsible for indirect or consequential loss, and our total responsibility to you is limited to the amount you paid us in the 12 months before the problem.',
      ],
    },
    {
      heading: 'Governing law',
      paragraphs: ['These terms are governed by the laws of India.'],
    },
    {
      heading: 'Contact',
      paragraphs: [`Questions about these terms: ${SUPPORT_EMAIL}.`],
    },
  ],
};

export const PRIVACY: LegalDocument = {
  slug: 'privacy',
  title: 'Privacy policy',
  label: 'Privacy',
  summary: 'What Macrotrophy keeps, why, and how you can remove it.',
  sections: [
    {
      heading: 'Who we are',
      paragraphs: [
        `Macrotrophy is run by ${OWNER_NAME} in India. This page explains what personal data the app handles and what you can do about it.`,
      ],
    },
    {
      heading: 'On your phone',
      paragraphs: [
        'Macrotrophy keeps a copy of your data on your phone, in the browser, so it opens and works without internet. The welcome tour uses sample data that stays on your phone and is never sent to us.',
      ],
    },
    {
      heading: 'Your account',
      paragraphs: [
        'Macrotrophy needs an account. We store the following on our servers so your training is backed up and in sync between your devices:',
      ],
      items: [
        'Your email address and your password. The password is stored in scrambled form by our sign in provider, so we cannot read it.',
        'Your profile: name, sex, date of birth, height, goal, experience, training days, session length, equipment, activity level, diet and, if you add one, your profile photo.',
        'Your routines, workouts, sets, body weight, body measurements and goals.',
        'Your food log, the foods you create, your nutrition targets, and your plan changes (for example a lighter week, or something that hurts that you told the app about).',
        // Added December 2026.
        'If you use Cycle and health: your period and symptom log, the health details you choose to add, and your situation, including "Pregnant or breastfeeding" if you pick it. It is used only to adjust your own plan (for example, no calorie cut in pregnancy) and is never sent to Macrotrophy AI, Community, groups, share cards or reports.',
        'If you use Community: your posts, replies, photos and reactions, the reports you make and the members you block.',
        'Your weekly reports.',
        'Messages you send us through the feedback page.',
        // Added November 2026.
        'Technical error reports when something in the app breaks, and which first steps you reached (finished the tour, set up, first workout, first food day): the screen, the app version and the error text. Never your food, notes, Macrotrophy AI messages or email.',
        'Your Pro status and the plan you chose.',
        // Added December 2026.
        'Your answers to the first questions before you create an account (goal, why, what gets in the way, experience, days, equipment, body, food). They stay on your phone until you create the account and are then saved with your profile. While you answer, the app also records which question screens were reached, with a random number for that visit and no name, email or answers, to see where people stop. That record is joined to your account once you create it and kept for 90 days.',
        "Where you first came from when you signed up: the kind of source (for example a search engine, an AI assistant, Instagram or another website), the website's name without the page, any campaign tag in the link (utm_source, utm_medium, utm_campaign) and the first page you opened. It is kept on your phone until you sign up and then sent once with your new account.",
      ],
    },
    // TODO(owner): have a lawyer check every section added in November 2026 (marked below).
    {
      // Added November 2026.
      heading: 'Groups and leaderboards',
      paragraphs: [
        'If you choose a username or join a group, members of that group see your username, your points and, if you allow it, your routine plan (days, exercises, sets and reps; never your weights, food or body). On the public leaderboard you choose how you appear: by name, by username, by initials, or not at all. Photos show only for name or username. You can change this any time on the leaderboard.',
        'You can report a person or a group from the app. Reports go only to the Macrotrophy team. A group admin can remove a member, who then cannot rejoin that group.',
      ],
    },
    {
      heading: 'Progress photos',
      paragraphs: ['Progress photos stay on your phone. They are never uploaded to our servers.'],
    },
    {
      heading: 'Apple Health (iPhone app, only if you connect it)',
      items: [
        'If you tap Connect Apple Health, Macrotrophy reads your steps, active calories, workouts and weight from Apple Health. It never writes anything to Apple Health.',
        'Steps, active calories and workouts are read on your phone when a screen shows them, to work out the calories you burned. They are not stored on our server.',
        'Weigh-ins from Apple Health are saved in your account like a weight you type, marked "From Apple Health", and only for days with no weigh-in of your own. They count in your weight trend and targets, and in Macrotrophy AI answers if you use it.',
        'Apple Health data is never used for advertising or sold. To stop, turn it off on the Activity page, or in Settings, Health, Data Access and Devices, Macrotrophy.',
      ],
    },
    {
      // Added December 2026, for the Play Store (Health Connect).
      heading: 'Health Connect (Android app, only if you connect it)',
      items: [
        'If you tap Connect Health Connect and allow it, Macrotrophy reads your steps, active calories burned, exercise sessions and weight from Health Connect. It never writes anything to Health Connect and asks for nothing else.',
        'Steps, active calories and exercise sessions are read on your phone when a screen shows them, to work out the calories you burned. They are not stored on our server.',
        'Weigh-ins from Health Connect are saved in your account like a weight you type, marked "From Health Connect", and only for days with no weigh-in of your own. They count in your weight trend and targets, and in Macrotrophy AI answers if you use it.',
        'Data from Health Connect is used only to show your activity and weight in Macrotrophy. It is never sold, never used for advertising, and never shared with anyone except as needed to run these features (for example syncing your weigh-ins to your account). Its use follows the Health Connect Permissions policy, including the Limited Use requirements.',
        'To stop, turn it off on the Activity page, or open Health Connect, App permissions, Macrotrophy.',
      ],
    },
    {
      heading: 'Notifications and voice (iPhone app, only if you allow them)',
      items: [
        'Workout, meal, weekly report and trial reminders are worked out and scheduled on your phone from your own logs. Nothing about them is sent to our server.',
        'For Community replies and mentions, duels and group results, we store your phone’s notification token with your account so Apple can deliver them. It is removed when you sign out, delete the account or delete the app. Each kind can be turned off in Settings, Notifications.',
        'If you speak a meal or a set, your phone’s speech recognition (Apple) turns it into text. We receive only the text, and only when you send it.',
      ],
    },
    {
      heading: 'Payments',
      paragraphs: [
        'Payments are processed by Razorpay. Razorpay collects your card, UPI or bank details directly. We never see or store them. We receive only the plan, the payment status and Razorpay reference numbers for your subscription and payments.',
        'If you buy Pro in the iPhone app, Apple processes the payment. We receive the plan, its dates, whether it renews and Apple transaction numbers, never your payment details.',
      ],
    },
    {
      heading: 'Macrotrophy AI, the AI assistant (Pro, only if you turn it on)',
      paragraphs: [
        'Macrotrophy AI is off until you turn it on. When you ask it a question or tap Explain, the app sends what is needed for that answer to a third-party AI service that writes it: your question, your recent Macrotrophy AI messages, your sets and records, body weight, height, age and sex, goals and targets, your food log and food names, your plan, any pain you reported and anything you asked it to remember. Your name, email and account details are never sent.',
        // Added November 2026.
        'When you log food with Macrotrophy AI (typing, a photo of your plate, a pack label or a menu), the text or photo is sent to a third-party AI service to work out the food. We do not store the photo. The AI service may keep what is sent.',
        'Notes you ask Macrotrophy AI to remember are kept on your phone and sent with your questions. You can see and delete them in Settings.',
        'The AI service may keep what is sent and use it to improve its products, so please do not include private details in your questions. We do not store your questions or the answers on our servers. Your Macrotrophy AI chat is kept only on your phone, for 7 days, and you can turn it off or clear the chat in Settings at any time.',
      ],
    },
    {
      heading: 'How we use your data',
      items: [
        'To run the app, keep your data in sync and show your progress.',
        'To turn Pro on and manage your subscription.',
        'To answer your messages and fix problems.',
      ],
      paragraphs: [
        'We do not sell your data. We do not show ads. We do not use third party analytics or tracking in the app.',
        // Added December 2026.
        'We count visits to our website as daily totals by source and page (for example 12 visits from Google to the home page). No cookies are used for this, and nothing that identifies you, your device or your address is stored with a visit.',
      ],
    },
    {
      heading: 'Who handles it for us',
      paragraphs: [
        'We use a small number of providers to run Macrotrophy: Supabase for the database and sign in, Cloudflare to host the app, Razorpay and Apple for payments, Brevo to send emails (account emails, and reports of Community content to our team), and third-party AI services for Macrotrophy AI when you turn it on. They process data to provide those services. Their servers may be in other countries.',
      ],
    },
    {
      heading: 'Keeping and deleting your data',
      items: [
        'You can export your data as CSV files from Settings.',
        'You can delete your account from the Account page. This removes your account and the data stored with it on our servers. If you pay with autopay, it is stopped first, so you are not charged again.',
        // Added November 2026.
        'While your account exists we keep its data so it stays backed up. Feedback and reports are kept until they are dealt with. Error reports and first-step counts from the app (technical details only) are kept for 30 days. Where you came from when you signed up, and the daily visit totals, are kept for 400 days.',
        'We may keep limited payment records for as long as the law requires.',
      ],
    },
    {
      heading: 'Your choices',
      paragraphs: [
        `You can see and correct your data in the app. You can ask us for a copy, a correction or a deletion by writing to ${SUPPORT_EMAIL}. We will reply as soon as we can.`,
      ],
    },
    {
      // Added November 2026. TODO(owner): confirm with a lawyer what the DPDP Act and its rules
      // require here (for example a named grievance officer and response time).
      heading: 'Grievances (Digital Personal Data Protection Act, 2023)',
      paragraphs: [
        `For any complaint about how your personal data is handled, write to our grievance contact, ${OWNER_NAME}, at ${SUPPORT_EMAIL}. We will acknowledge it and reply as soon as we can.`,
      ],
    },
    {
      heading: 'Security',
      paragraphs: [
        'Data is sent over encrypted connections, and each account can reach only its own data. No online service is perfectly secure, so please use a strong password that you do not use anywhere else.',
      ],
    },
    {
      heading: 'Children',
      paragraphs: [
        // TODO(owner): confirm the minimum age with a lawyer.
        `Macrotrophy is for people aged 18 and over, or 13 and over with a parent's permission. The app never plans a calorie deficit for anyone under 18. If you believe a child has given us data without a parent's permission, write to ${SUPPORT_EMAIL} and we will delete it.`,
      ],
    },
    {
      heading: 'Changes to this policy',
      paragraphs: [
        'If we change this policy in an important way, we will show a notice in the app and update the date at the top of this page.',
      ],
    },
  ],
};

export const REFUNDS: LegalDocument = {
  slug: 'refunds',
  title: 'Cancellation and refund policy',
  label: 'Cancellation and refunds',
  summary: 'How to cancel Pro, and when a payment can be refunded.',
  sections: [
    {
      heading: 'Free trial',
      paragraphs: [
        `New accounts get ${TRIAL_DAYS} days of Pro for free, with no payment details. Nothing is charged, so there is nothing to refund.`,
      ],
    },
    {
      heading: 'Cancel any time',
      items: [
        'Open the Pro page in the app, find your plan and choose Turn off renewal. A plan you paid for once does not renew, so there is nothing to cancel.',
        'There is no cancellation fee.',
        'Pro stays on until the end of the period you have already paid for. After that it ends and you are not charged again.',
        'To avoid the next charge, cancel before your renewal date.',
      ],
    },
    {
      heading: 'No refunds',
      paragraphs: [
        'Payments for Pro are not refundable. This includes the unused part of a period, and monthly, 3 month and yearly plans alike. You keep Pro until the end of the period you paid for.',
      ],
    },
    {
      heading: 'When we make a mistake',
      paragraphs: [
        'If you were charged twice for the same period, or charged and Pro did not turn on, write to us within 7 days at the address below. We will fix it, or refund the charge that should not have happened.',
        'Approved refunds are sent back to the same card, UPI account or bank account you paid with. They usually reach you within 5 to 7 working days, depending on your bank.',
      ],
    },
    {
      heading: 'Bought in the iPhone app',
      paragraphs: [
        'Pro bought in the iPhone app is billed by Apple. Cancel it in Settings on your iPhone: your name, then Subscriptions. Refunds for these purchases are decided by Apple, and you can ask for one at reportaproblem.apple.com. Nothing in this policy limits what Apple offers.',
      ],
    },
    {
      heading: 'If a renewal fails',
      paragraphs: [
        'If a renewal payment cannot be collected, Razorpay may try again. If it still cannot be collected, your plan stops and Pro ends when the period you paid for is over.',
      ],
    },
    {
      heading: 'Contact',
      paragraphs: [
        `For billing questions, write to ${SUPPORT_EMAIL}. Please include the email you used to sign up.`,
      ],
    },
  ],
};

export const CONTACT: LegalDocument = {
  slug: 'contact',
  title: 'Contact us',
  label: 'Contact',
  summary: 'How to reach the Macrotrophy team, by email or on Instagram.',
  sections: [
    {
      heading: 'What to write to us about',
      items: [
        'Billing, plans and refund questions.',
        'Problems with your account or with signing in.',
        'Bugs and ideas for new features: tell us what you want in Macrotrophy and we will build it as soon as we can. You can also use the feedback page inside the app.',
        'Requests about your data, such as a copy or a deletion.',
      ],
    },
    {
      heading: 'Reply time',
      paragraphs: [
        'We aim to reply within 2 working days. Please include the email you signed up with so we can find your account.',
      ],
    },
  ],
};

// December 2026: a public page for deleting an account, as Google Play asks for.
export const DELETE_ACCOUNT: LegalDocument = {
  slug: 'delete-account',
  title: 'Delete your account',
  label: 'Delete account',
  summary: 'How to delete your Macrotrophy account and the data stored with it.',
  sections: [
    {
      heading: 'Delete it in the app',
      items: [
        'Open Macrotrophy and sign in.',
        'Go to More, then Account.',
        'Tap Delete my account, type DELETE and confirm.',
      ],
      paragraphs: [
        'If you pay with autopay, it is stopped first, so you are not charged again. Export your data from Settings first if you want a copy.',
      ],
    },
    {
      heading: 'Cannot sign in?',
      paragraphs: [
        `Email ${SUPPORT_EMAIL} from the address you signed up with and ask us to delete your account. We delete it within 7 days and reply when it is done.`,
      ],
    },
    {
      heading: 'What is deleted',
      items: [
        'Your account, profile and profile photo.',
        'Your workouts, routines, food log, body weight, measurements, goals, cycle log, plans and weekly reports.',
        'Your username, group memberships, leaderboard history, Community posts, replies and photos.',
        'Your Macrotrophy AI chat lives only on your phone and goes when you sign out.',
      ],
    },
    {
      heading: 'What we keep',
      items: [
        'Limited payment records, for as long as the law requires.',
        'Reports about Community content that are still being dealt with, without your account.',
        'Error reports (technical details only) for up to 30 days.',
      ],
    },
  ],
};

export const LEGAL_DOCUMENTS: LegalDocument[] = [TERMS, PRIVACY, REFUNDS, CONTACT, DELETE_ACCOUNT];
