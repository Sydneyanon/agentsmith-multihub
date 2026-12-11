def pytest_configure(config):
    config.addinivalue_line("markers", "gte: runs on the cloned GTE contest repository")
