/// <reference path="../pb_data/types.d.ts" />

/**
 * Team fund ("Kasse"):
 *   penalty_types   – fines catalogue (e.g. "Zu spät zum Training", 2 €)
 *   penalties       – fines given to members
 *   contributions   – contributions everybody has to pay (columns of the contribution list)
 *   transactions    – every payment in or out of the team fund. Paying a fine or a
 *                     contribution creates a transaction linked to it, so the
 *                     transactions are the single source of truth for "paid".
 *   members.excluded_contributions – members who don't have to pay a contribution
 *
 * Only staff accounts with the role coach or treasurer of the same team can read or
 * change anything here. Nothing is public.
 */
migrate(
  (app) => {
    const teams = app.findCollectionByNameOrId("teams");
    const members = app.findCollectionByNameOrId("members");

    const treasurer =
      `(@request.auth.id != "" && @request.auth.team = team && ` +
      `(@request.auth.role = "coach" || @request.auth.role = "treasurer"))`;
    const rules = (sameTeamFields) => {
      const checks = sameTeamFields
        .map((f) => ` && (@request.body.${f}:isset = false || @request.body.${f} = "" || @request.body.${f}.team = @request.auth.team)`)
        .join("");
      return {
        listRule: treasurer,
        viewRule: treasurer,
        createRule:
          `@request.auth.id != "" && @request.body.team = @request.auth.team && ` +
          `(@request.auth.role = "coach" || @request.auth.role = "treasurer")${checks}`,
        updateRule: `${treasurer} && (@request.body.team:isset = false || @request.body.team = @request.auth.team)${checks}`,
        deleteRule: treasurer,
      };
    };
    const teamField = { name: "team", type: "relation", collectionId: teams.id, maxSelect: 1, required: true, cascadeDelete: true };
    const autodates = [
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ];

    const penaltyTypes = new Collection({
      type: "base",
      name: "penalty_types",
      ...rules([]),
      fields: [
        teamField,
        { name: "name", type: "text", required: true, max: 100 },
        { name: "amount", type: "number", min: 0 },
        ...autodates,
      ],
    });
    app.save(penaltyTypes);

    const penalties = new Collection({
      type: "base",
      name: "penalties",
      ...rules(["member", "penalty_type"]),
      fields: [
        teamField,
        { name: "member", type: "relation", collectionId: members.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "penalty_type", type: "relation", collectionId: penaltyTypes.id, maxSelect: 1 },
        { name: "title", type: "text", required: true, max: 100 },
        { name: "amount", type: "number", min: 0, required: true },
        { name: "date", type: "date", required: true },
        { name: "note", type: "text", max: 300 },
        ...autodates,
      ],
      indexes: ["CREATE INDEX idx_penalties_team ON penalties (team)"],
    });
    app.save(penalties);

    const contributions = new Collection({
      type: "base",
      name: "contributions",
      ...rules([]),
      fields: [
        teamField,
        { name: "name", type: "text", required: true, max: 100 },
        { name: "amount", type: "number", min: 0, required: true },
        { name: "due", type: "date" },
        ...autodates,
      ],
    });
    app.save(contributions);

    members.fields.add(
      new RelationField({ name: "excluded_contributions", collectionId: contributions.id, maxSelect: 200 }),
    );
    app.save(members);

    const transactions = new Collection({
      type: "base",
      name: "transactions",
      ...rules(["member", "penalty", "contribution"]),
      fields: [
        teamField,
        { name: "date", type: "date", required: true },
        // Positive = money into the team fund, negative = money out. Never 0.
        { name: "amount", type: "number", required: true },
        { name: "category", type: "select", values: ["contribution", "penalty", "income", "expense"], maxSelect: 1, required: true },
        { name: "description", type: "text", max: 300 },
        { name: "member", type: "relation", collectionId: members.id, maxSelect: 1 },
        { name: "penalty", type: "relation", collectionId: penalties.id, maxSelect: 1 },
        { name: "contribution", type: "relation", collectionId: contributions.id, maxSelect: 1 },
        // Name of the staff member who booked it (set by the server).
        { name: "booked_by", type: "text", max: 200 },
        ...autodates,
      ],
      indexes: [
        "CREATE INDEX idx_transactions_team_date ON transactions (team, date)",
        // A fine can only be paid once, a contribution once per member.
        "CREATE UNIQUE INDEX idx_transactions_penalty ON transactions (penalty) WHERE penalty != ''",
        "CREATE UNIQUE INDEX idx_transactions_contribution ON transactions (contribution, member) WHERE contribution != ''",
      ],
    });
    app.save(transactions);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("transactions"));
    const members = app.findCollectionByNameOrId("members");
    members.fields.removeByName("excluded_contributions");
    app.save(members);
    app.delete(app.findCollectionByNameOrId("contributions"));
    app.delete(app.findCollectionByNameOrId("penalties"));
    app.delete(app.findCollectionByNameOrId("penalty_types"));
  },
);
