export function createStationController(stationService) {
  return {
    create: async (req, res) => {
      const station = await stationService.createStation(req.validatedBody);
      res.status(201).json({ status: 'success', data: { station } });
    },

    list: async (req, res) => {
      const stations = await stationService.getStations(req.validatedQuery, req.user);
      res.status(200).json({ status: 'success', data: { stations } });
    },

    get: async (req, res) => {
      const station = await stationService.getStation(req.params.id, req.user);
      res.status(200).json({ status: 'success', data: { station } });
    },

    update: async (req, res) => {
      const station = await stationService.updateStation(
        req.params.id,
        req.validatedBody,
      );
      res.status(200).json({ status: 'success', data: { station } });
    },

    setStatus: async (req, res) => {
      const station = await stationService.setStationStatus(
        req.params.id,
        req.validatedBody.status,
      );
      res.status(200).json({ status: 'success', data: { station } });
    },
  };
}
