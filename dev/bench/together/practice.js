// Offline coordinator double. The real Python handler is never registered.
// Only the view travels back to the card. Remounting reloads the committed snapshot.
const PracticePet = ((rules, engine) => {
  function create(species, pet_ref) {
    let snapshot = {revision: 0, history: []};
    function view() {
      const {revision, history} = snapshot;
      return {version: 1, revision, tier: rules.growth(revision),
        outcome: history.at(-1) ?? null, preference: rules.preference(history) ?? null};
    }
    function finish(data) {
      if (data.pet_ref !== pet_ref) return {result: "pet_changed"};
      if (data.version !== 1 || data.activity_id !== engine.activities[species] ||
          !["A", "B"].includes(data.approach)) return {result: "illegal"};
      if (data.request_id === snapshot.receipt?.request_id) {
        return JSON.stringify(data) === JSON.stringify(snapshot.receipt)
          ? {result: "ok", ...view()} : {result: "illegal"};
      }
      if (data.revision !== snapshot.revision) return {result: "changed", ...view()};
      snapshot = {revision: data.revision + 1, receipt: {...data},
        history: rules.remember(snapshot.history, data.approach)};
      return {result: "ok", ...view()};
    }
    return {pet_ref, view, finish};
  }
  return Object.freeze({create});
})(typeof module === "undefined" ? WoodlandRules : require("./rules"),
   typeof module === "undefined" ? TogetherEngine : require("./engine"));
if (typeof module !== "undefined") module.exports = PracticePet;
