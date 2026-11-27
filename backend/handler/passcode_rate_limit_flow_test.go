package handler

import (
	"bufio"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/suite"
	"github.com/teamhanko/hanko/backend/v3/config"
	"github.com/teamhanko/hanko/backend/v3/test"
)

// A second login flow for the same email inside the passcode rate limit window gets no passcode.
// Entering a code there (e.g. the one from the first flow's email) must be treated like an invalid
// passcode, not end the flow with a technical error (#3171).

func TestPasscodeRateLimitFlowSuite(t *testing.T) {
	t.Parallel()
	suite.Run(t, new(passcodeRateLimitFlowSuite))
}

type passcodeRateLimitFlowSuite struct {
	test.Suite
}

type flowResponse struct {
	Name      string `json:"name"`
	CsrfToken string `json:"csrf_token"`
	Error     *struct {
		Code string `json:"code"`
	} `json:"error"`
	Actions map[string]struct {
		Href   string `json:"href"`
		Inputs map[string]struct {
			Error *struct {
				Code string `json:"code"`
			} `json:"error"`
		} `json:"inputs"`
	} `json:"actions"`
}

func (s *passcodeRateLimitFlowSuite) TestVerifyPasscodeInRateLimitedFlow() {
	if testing.Short() {
		s.T().Skip("skipping test in short mode.")
	}
	s.Require().NoError(s.LoadFixtures("../test/fixtures/passcode"))

	smtpHost, smtpPort := startSMTPSink(s.T())
	cfg := test.DefaultConfig
	cfg.EmailDelivery.SMTP = config.SMTP{Host: smtpHost, Port: smtpPort}
	cfg.Email.UseAsLoginIdentifier = true
	cfg.Email.MaxLength = 100
	cfg.RateLimiter = config.RateLimiter{
		Enabled:        true,
		Store:          config.RATE_LIMITER_STORE_IN_MEMORY,
		PasscodeLimits: config.RateLimits{Tokens: 1, Interval: 5*time.Minute + 30*time.Second},
		PasswordLimits: config.RateLimits{Tokens: 5, Interval: time.Minute},
		OTPLimits:      config.RateLimits{Tokens: 5, Interval: time.Minute},
		TokenLimits:    config.RateLimits{Tokens: 5, Interval: time.Minute},
	}
	e := NewPublicRouter(&cfg, s.Storage, nil, nil)

	email := "john.doe@example.com"
	flowA := s.startLogin(e, email)
	s.Equal("passcode_confirmation", flowA.Name)
	s.Nil(flowA.Error)

	status, flowB := s.loginUntilPasscode(e, email)
	s.Equal(http.StatusTooManyRequests, status)
	s.Equal("passcode_confirmation", flowB.Name)
	s.Require().NotNil(flowB.Error)
	s.Equal("rate_limit_exceeded", flowB.Error.Code)

	status, verified := s.act(e, flowB, "verify_passcode", map[string]any{"code": "123456"})
	s.Equal(http.StatusBadRequest, status)
	s.Equal("passcode_confirmation", verified.Name)
	s.Require().NotNil(verified.Error)
	s.Equal("form_data_invalid_error", verified.Error.Code)
	codeInput := verified.Actions["verify_passcode"].Inputs["code"]
	s.Require().NotNil(codeInput.Error)
	s.Equal("passcode_invalid", codeInput.Error.Code)
}

func (s *passcodeRateLimitFlowSuite) startLogin(e http.Handler, email string) flowResponse {
	status, res := s.loginUntilPasscode(e, email)
	s.Require().Equal(http.StatusOK, status)
	return res
}

func (s *passcodeRateLimitFlowSuite) loginUntilPasscode(e http.Handler, email string) (int, flowResponse) {
	status, res := s.post(e, "/login", nil)
	s.Require().Equal(http.StatusOK, status)
	status, res = s.act(e, res, "register_client_capabilities", map[string]any{
		"webauthn_available":                        false,
		"webauthn_conditional_mediation_available":  false,
		"webauthn_platform_authenticator_available": false,
	})
	s.Require().Equal(http.StatusOK, status)
	return s.act(e, res, "continue_with_login_identifier", map[string]any{"email": email})
}

func (s *passcodeRateLimitFlowSuite) act(e http.Handler, res flowResponse, action string, input map[string]any) (int, flowResponse) {
	a, ok := res.Actions[action]
	s.Require().True(ok, "action %s missing in state %s", action, res.Name)
	return s.post(e, a.Href, map[string]any{"input_data": input, "csrf_token": res.CsrfToken})
}

func (s *passcodeRateLimitFlowSuite) post(e http.Handler, path string, body map[string]any) (int, flowResponse) {
	raw, err := json.Marshal(body)
	s.Require().NoError(err)
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(string(raw)))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	e.ServeHTTP(rec, req)
	var res flowResponse
	s.Require().NoError(json.Unmarshal(rec.Body.Bytes(), &res), rec.Body.String())
	return rec.Code, res
}

// startSMTPSink accepts mail on a local port and throws it away, so the first flow can send its passcode.
func startSMTPSink(t *testing.T) (string, string) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("smtp sink: %v", err)
	}
	t.Cleanup(func() { _ = listener.Close() })
	go func() {
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			go serveSMTP(conn)
		}
	}()
	host, port, _ := net.SplitHostPort(listener.Addr().String())
	return host, port
}

func serveSMTP(conn net.Conn) {
	defer conn.Close()
	r := bufio.NewReader(conn)
	reply := func(line string) { _, _ = fmt.Fprintf(conn, "%s\r\n", line) }
	reply("220 sink")
	inData := false
	for {
		line, err := r.ReadString('\n')
		if err != nil {
			return
		}
		cmd := strings.ToUpper(strings.TrimSpace(line))
		switch {
		case inData && cmd == ".":
			inData = false
			reply("250 queued")
		case inData:
		case strings.HasPrefix(cmd, "EHLO"), strings.HasPrefix(cmd, "HELO"):
			reply("250 sink")
		case cmd == "DATA":
			inData = true
			reply("354 go ahead")
		case cmd == "QUIT":
			reply("221 bye")
			return
		default:
			reply("250 ok")
		}
	}
}
