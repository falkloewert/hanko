# Go tests of the factory sandbox. Upstream's test suites start PostgreSQL and Redis through the Docker
# socket (dockertest); the sandbox never hands out the socket. test-adapter.patch, applied only in this
# image and never to the repository, makes backend/test/database.go create one database per suite on
# the sandbox's "testdb" (FACTORY_TEST_DB_HOST) and the Redis locker suite use "testredis"
# (FACTORY_TEST_REDIS_ADDR).
FROM golang:1.26
WORKDIR /workspace
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
COPY factory/unit/test-adapter.patch /tmp/
RUN git apply -p2 /tmp/test-adapter.patch
RUN HANKO_VERSION=factory go generate ./... && go build ./test/
COPY factory/evidence/converters/gotest-tap.sh /usr/local/bin/factory-gotest-tap
CMD ["sleep", "infinity"]
