# Mindmap · Water Tracking App

> Ideation artifact. A map of the problem space, users, features, and risks for a water (hydration) tracking app. Renders natively on GitHub via Mermaid.

```mermaid
mindmap
  root((Water Tracking App))
    Users
      Busy professionals
        Forget to drink during meetings
      Fitness enthusiasts
        Sweat loss and electrolytes
      Health-driven
        Kidney stones, UTIs, pregnancy
        Doctor-recommended intake
      Older adults
        Reduced thirst signal
      Parents
        Track kids' intake
    Core Tracking
      Quick log
        One-tap preset cups
        Custom amounts
        Undo and edit
      Drink types
        Water
        Tea and coffee with hydration factor
        Juice, milk, sports drinks
        Caffeine and alcohol flags
      Logging surfaces
        Home screen widget
        Smartwatch
        Voice assistant
        Smart bottle sync
    Personalized Goals
      Baseline from weight, age, sex
      Activity-adjusted
        Workout sync from health apps
      Weather-adjusted
        Heat and humidity
      Life stage
        Pregnancy and breastfeeding
      Manual override
    Reminders
      Smart scheduling
        Skip during meetings via calendar
        Quiet hours and sleep
      Pace-based nudges
        Behind-schedule alerts
      Context triggers
        After workout
        Waking up
        Before meals
      Avoid notification fatigue
    Insights and Feedback
      Daily progress ring
      Weekly and monthly trends
      Streaks
      Time-of-day patterns
      Correlations
        Sleep, energy, headaches
      AI coach
        Plain-language tips
        Weekly summary
    Engagement
      Gamification
        Badges and milestones
        Visual plant or pet that grows
      Social
        Challenges with friends
        Team and workplace wellness
      Rewards
    Integrations
      Apple Health and Google Health Connect
      Wearables
        Apple Watch, Fitbit, Garmin
      Smart bottles
      Calendar
      Weather API
    Monetization
      Freemium
        Free core logging
        Premium insights and AI coach
      Hardware partnerships
      B2B corporate wellness
      Avoid intrusive ads
    Success Metrics
      Day-7 and Day-30 retention
      Logs per active day
      Percent of days goal met
      Reminder-to-log conversion
      Notification opt-out rate
    Risks and Guardrails
      Not medical advice
        Disclaimers
        Over-hydration warnings
        Escalate for medical conditions
      Privacy
        Health data consent
        HIPAA and GDPR considerations
      Logging fatigue
        Friction kills retention
      Accessibility
        Large targets, screen readers
```

## How to read it

| Branch | Key question it answers |
|---|---|
| **Users** | Who has a real hydration problem, and why? |
| **Core Tracking** | How do we make logging nearly effortless? |
| **Personalized Goals** | What is the *right* amount for this person today? |
| **Reminders** | How do we nudge without becoming noise? |
| **Insights and Feedback** | Why should users care beyond a number? |
| **Engagement** | What brings users back on day 30? |
| **Integrations** | Where does data come from without manual input? |
| **Monetization** | Who pays, and for what? |
| **Success Metrics** | How do we know it works? |
| **Risks and Guardrails** | What could hurt users or the business? |

## Open questions

- Is the biggest drop-off caused by **forgetting to drink** or **forgetting to log**? (Determines whether reminders or passive tracking matter more.)
- Which segment has the strongest willingness to pay: fitness, health-condition, or corporate wellness?
- Where should the AI coach stop and defer to a clinician?
