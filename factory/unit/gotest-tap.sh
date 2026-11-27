#!/bin/sh
# go test -json on stdin -> TAP case lines for the evidence kit ("ok N - pkg Test", "not ok", "# SKIP").
# Every test and subtest is a case; a package that fails without a failing test (build error, panic,
# TestMain) is a failing case of its own. Non-JSON lines (compiler output) are passed through as comments.
# ponytail: shell + awk, no JSON parser; candidate for the kit once a second Go project needs it.
awk '
function field(name,   m) {
  if (match($0, "\"" name "\":\"[^\"]*\"")) { m = substr($0, RSTART, RLENGTH); sub("^\"" name "\":\"", "", m); sub("\"$", "", m); return m }
  return ""
}
!/^\{/ { print "# " $0; next }
{
  action = field("Action"); pkg = field("Package"); t = field("Test")
  if (action != "pass" && action != "fail" && action != "skip") next
  if (t != "") {
    n++
    if (action == "pass") print "ok " n " - " pkg " " t
    else if (action == "skip") print "ok " n " - " pkg " " t " # SKIP"
    else { print "not ok " n " - " pkg " " t; failed[pkg] = 1 }
  } else if (action == "fail" && !(pkg in failed)) {
    n++; print "not ok " n " - " pkg " (package failed: build error, panic or TestMain)"
  }
}
END { print "1.." n }'
